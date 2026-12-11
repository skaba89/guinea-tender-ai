import { chmod, lstat, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { compileProposalDraft, type ApprovedContent, type ProposalRequirement } from './proposal-draft';
import { renderProposalDocx } from './proposal-docx';
import { renderFinancialXlsx } from './financial-xlsx';
import { buildDossierManifest, type DossierRequirement } from './dossier-manifest';
import { exportDossierChecklist } from './dossier-export';
import { buildDraftPackage } from './draft-package';
import type { QuoteLine } from './quotation';

/**
 * Document factory jobs reuse the Office, checklist, manifest, and ZIP builders.
 * PDF bytes are not produced in this process. A kind that needs a PDF renderer
 * fails closed with `pdf_worker_not_invoked`. The isolated worker image under
 * deploy/document-worker remains a separate gate and is never called from here.
 */
export const PDF_WORKER_NOT_INVOKED = 'pdf_worker_not_invoked' as const;
const SENSITIVE_KEYS = new Set(['cost', 'margin', 'coutInterne', 'marge']);
const BLOCKED_KEYS = new Set([...SENSITIVE_KEYS, '__proto__', 'constructor', 'prototype']);
const JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const SAFE_FILE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,100}$/;
const FAILURE_REASON = /^[a-z0-9_]{1,80}$/;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const CSV = 'text/csv; charset=utf-8';
const JSON_TYPE = 'application/json; charset=utf-8';
const ZIP = 'application/zip';
const MEDIA_TYPES = new Set([DOCX, XLSX, CSV, JSON_TYPE, ZIP]);
const FILE_NAMES = new Set(['memoire-technique.docx', 'lettre-de-soumission.docx', 'offre-financiere.xlsx', 'conformite.csv', 'manifeste-administratif.json', 'dossier-brouillon.zip']);

export const DOCUMENT_FACTORY_KINDS = [
  'memoir_docx',
  'financial_xlsx',
  'compliance_csv',
  'submission_letter_docx',
  'administrative_manifest',
  'zip_package',
  'proposal_pdf',
] as const;
export type DocumentFactoryKind = (typeof DOCUMENT_FACTORY_KINDS)[number];
export type DocumentFactoryStatus = 'queued' | 'running' | 'ready' | 'failed';

export type DocumentFactoryLine = {
  id: string;
  quantity: number;
  unitPriceMinor: number;
  unitCostMinor?: number;
  cost?: unknown;
  margin?: unknown;
  coutInterne?: unknown;
  marge?: unknown;
};
export type DocumentFactoryPayload = {
  title?: string;
  requirements?: readonly ProposalRequirement[];
  library?: readonly ApprovedContent[];
  currency?: string;
  lines?: readonly DocumentFactoryLine[];
  dossierRequirements?: readonly DossierRequirement[];
  inventoryComplete?: boolean;
  notes?: unknown;
};

export type DocumentFactoryJobRecord = {
  id: string;
  companyId: string;
  kind: string;
  status: DocumentFactoryStatus;
  progress: number;
  submissionAuthorized: false;
  sha256: string | null;
  byteLength: number | null;
  failureReason: string | null;
  mediaType: string | null;
  filename: string | null;
  history: DocumentFactoryStatus[];
};

type StoredJob = DocumentFactoryJobRecord & { version: 1 };

export class DocumentFactoryError extends Error {
  constructor(message: string, readonly code: 'unavailable' | 'invalid' | 'not_found' | 'integrity' | 'forbidden' = 'invalid') {
    super(message);
  }
}

export function resolveDocumentFactoryRoot(env: NodeJS.ProcessEnv = process.env): string | null {
  const root = env.DOCUMENT_FACTORY_ROOT;
  if (!root || !isAbsolute(root)) return null;
  return root;
}

/** Synchronous gate: PDF kinds never leave this function toward a renderer. */
export function pdfWorkerGate(kind: string): typeof PDF_WORKER_NOT_INVOKED | null {
  if (kind === 'proposal_pdf' || kind === 'pdf' || kind.endsWith('_pdf')) return PDF_WORKER_NOT_INVOKED;
  return null;
}

export function stripInternalCommercialKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripInternalCommercialKeys);
  if (!value || typeof value !== 'object') return value;
  const copy: Record<string, unknown> = Object.create(null);
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (BLOCKED_KEYS.has(key)) continue;
    copy[key] = stripInternalCommercialKeys(child);
  }
  return copy;
}

function assertRoot(root: string) {
  if (typeof root !== 'string' || !isAbsolute(root)) throw new DocumentFactoryError('Absolute private root required', 'unavailable');
}

function assertCompanyId(companyId: string) {
  if (typeof companyId !== 'string' || companyId.length < 1 || companyId.length > 200 || companyId !== companyId.trim()) {
    throw new DocumentFactoryError('Invalid company', 'invalid');
  }
  if (companyId.includes('/') || companyId.includes('\\') || companyId.includes('\0')) throw new DocumentFactoryError('Invalid company', 'invalid');
}

function scope(companyId: string) {
  return createHash('sha256').update(companyId, 'utf8').digest('hex');
}

function sameHash(expected: string, actual: string) {
  if (!SHA256_HEX.test(expected) || !SHA256_HEX.test(actual)) return false;
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'));
}

async function ensurePrivateDir(path: string) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const info = await lstat(path);
  if (info.isSymbolicLink() || !info.isDirectory()) throw new DocumentFactoryError('Invalid storage', 'unavailable');
  await chmod(path, 0o700);
}

async function writePrivate(path: string, data: Buffer | string) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, path);
  await chmod(path, 0o600);
}

function assertJsonBudget(value: unknown, depth = 0, state: { nodes: number } = { nodes: 0 }): void {
  if (depth > 8 || ++state.nodes > 5000) throw new DocumentFactoryError('Invalid payload', 'invalid');
  if (typeof value === 'string') {
    if (value.length > 20000) throw new DocumentFactoryError('Invalid payload', 'invalid');
    return;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new DocumentFactoryError('Invalid payload', 'invalid');
    return;
  }
  if (value === null || typeof value === 'boolean' || typeof value === 'undefined') return;
  if (Array.isArray(value)) {
    if (value.length > 1000) throw new DocumentFactoryError('Invalid payload', 'invalid');
    for (const item of value) assertJsonBudget(item, depth + 1, state);
    return;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length > 200) throw new DocumentFactoryError('Invalid payload', 'invalid');
    for (const [key, child] of entries) {
      if (key.length > 200) throw new DocumentFactoryError('Invalid payload', 'invalid');
      assertJsonBudget(child, depth + 1, state);
    }
    return;
  }
  throw new DocumentFactoryError('Invalid payload', 'invalid');
}

function blank(id: string, companyId: string, kind: string): StoredJob {
  return {
    version: 1,
    id,
    companyId,
    kind,
    status: 'queued',
    progress: 0,
    submissionAuthorized: false,
    sha256: null,
    byteLength: null,
    failureReason: null,
    mediaType: null,
    filename: null,
    history: ['queued'],
  };
}

function toRecord(stored: StoredJob): DocumentFactoryJobRecord {
  return {
    id: stored.id,
    companyId: stored.companyId,
    kind: stored.kind,
    status: stored.status,
    progress: stored.progress,
    submissionAuthorized: false,
    sha256: stored.sha256,
    byteLength: stored.byteLength,
    failureReason: stored.failureReason,
    mediaType: stored.mediaType,
    filename: stored.filename,
    history: [...stored.history],
  };
}

async function persist(jobDir: string, stored: StoredJob) {
  await writePrivate(join(jobDir, 'status.json'), JSON.stringify(stored));
}

function transition(stored: StoredJob, status: DocumentFactoryStatus, progress: number, patch: Partial<StoredJob> = {}): StoredJob {
  return { ...stored, ...patch, status, progress, submissionAuthorized: false, history: [...stored.history, status] };
}

function titleOf(payload: DocumentFactoryPayload, fallback: string) {
  const title = payload.title?.trim() || fallback;
  if (!title || title.length > 500) throw new DocumentFactoryError('Invalid payload', 'invalid');
  return title;
}

function draftOf(payload: DocumentFactoryPayload) {
  if (!payload.requirements?.length) throw new DocumentFactoryError('Invalid payload', 'invalid');
  return compileProposalDraft(payload.requirements, payload.library ?? []);
}

function linesOf(payload: DocumentFactoryPayload): QuoteLine[] {
  if (!payload.currency || !/^[A-Z]{3}$/.test(payload.currency) || !payload.lines?.length) throw new DocumentFactoryError('Invalid payload', 'invalid');
  return payload.lines.map(line => ({ id: line.id, quantity: line.quantity, unitPriceMinor: line.unitPriceMinor, unitCostMinor: 0 }));
}

function manifestOf(payload: DocumentFactoryPayload) {
  if (!payload.dossierRequirements?.length || typeof payload.inventoryComplete !== 'boolean') throw new DocumentFactoryError('Invalid payload', 'invalid');
  return buildDossierManifest(payload.dossierRequirements, payload.inventoryComplete);
}

function publicLines(payload: DocumentFactoryPayload) {
  return (payload.lines ?? []).map(line => ({ id: line.id, quantity: line.quantity, unitPriceMinor: line.unitPriceMinor }));
}

function snapshot(payload: DocumentFactoryPayload) {
  const stripped = stripInternalCommercialKeys(payload) as DocumentFactoryPayload;
  return Buffer.from(JSON.stringify({
    title: stripped.title ?? null,
    requirements: stripped.requirements ?? null,
    library: stripped.library ?? null,
    currency: stripped.currency ?? null,
    lines: publicLines(stripped),
    dossierRequirements: stripped.dossierRequirements ?? null,
    inventoryComplete: stripped.inventoryComplete ?? null,
    notes: stripped.notes ?? null,
    submissionAuthorized: false,
  }));
}

function renderKind(kind: string, payload: DocumentFactoryPayload): { bytes: Buffer; mediaType: string; filename: string } {
  if (pdfWorkerGate(kind)) throw new DocumentFactoryError(PDF_WORKER_NOT_INVOKED, 'invalid');
  switch (kind) {
    case 'memoir_docx':
      return { bytes: renderProposalDocx(titleOf(payload, 'Mémoire technique — brouillon'), draftOf(payload)), mediaType: DOCX, filename: 'memoire-technique.docx' };
    case 'submission_letter_docx':
      return { bytes: renderProposalDocx(titleOf(payload, 'Lettre de soumission — brouillon'), draftOf(payload)), mediaType: DOCX, filename: 'lettre-de-soumission.docx' };
    case 'financial_xlsx':
      return { bytes: renderFinancialXlsx(payload.currency!, linesOf(payload)), mediaType: XLSX, filename: 'offre-financiere.xlsx' };
    case 'compliance_csv':
      return { bytes: Buffer.from(exportDossierChecklist(manifestOf(payload)), 'utf8'), mediaType: CSV, filename: 'conformite.csv' };
    case 'administrative_manifest': {
      const manifest = manifestOf(payload);
      return { bytes: Buffer.from(JSON.stringify({ ...manifest, submissionAuthorized: false }), 'utf8'), mediaType: JSON_TYPE, filename: 'manifeste-administratif.json' };
    }
    case 'zip_package':
      return { bytes: packageZip(payload), mediaType: ZIP, filename: 'dossier-brouillon.zip' };
    default:
      throw new DocumentFactoryError('Invalid kind', 'invalid');
  }
}

function packageZip(payload: DocumentFactoryPayload) {
  const stripped = stripInternalCommercialKeys(payload) as DocumentFactoryPayload;
  const files: { name: string; content: Buffer }[] = [];
  if (stripped.requirements?.length) files.push({ name: 'proposal.docx', content: renderProposalDocx(titleOf(stripped, 'Dossier de candidature — brouillon'), draftOf(stripped)) });
  if (stripped.currency && stripped.lines?.length) files.push({ name: 'financial.xlsx', content: renderFinancialXlsx(stripped.currency, linesOf(stripped)) });
  if (stripped.dossierRequirements?.length && typeof stripped.inventoryComplete === 'boolean') {
    const manifest = buildDossierManifest(stripped.dossierRequirements, stripped.inventoryComplete);
    files.push({ name: 'administrative-manifest.json', content: Buffer.from(JSON.stringify({ ...manifest, submissionAuthorized: false }), 'utf8') });
    files.push({ name: 'compliance.csv', content: Buffer.from(exportDossierChecklist(manifest), 'utf8') });
  }
  files.push({ name: 'factory-payload.json', content: snapshot(stripped) });
  for (const file of files) if (!SAFE_FILE.test(file.name)) throw new DocumentFactoryError('Invalid payload', 'invalid');
  return buildDraftPackage(files);
}

function failureReasonFor(error: unknown) {
  if (error instanceof DocumentFactoryError && error.message === PDF_WORKER_NOT_INVOKED) return PDF_WORKER_NOT_INVOKED;
  if (error instanceof DocumentFactoryError && error.code === 'invalid') return 'invalid_payload';
  return 'generation_failed';
}

export async function createDocumentFactoryJob(root: string, input: { companyId: string; kind: string; payload?: DocumentFactoryPayload }): Promise<DocumentFactoryJobRecord> {
  assertRoot(root);
  assertCompanyId(input.companyId);
  if (typeof input.kind !== 'string' || input.kind.length < 1 || input.kind.length > 80) throw new DocumentFactoryError('Invalid kind', 'invalid');
  const payload = input.payload ?? {};
  assertJsonBudget(payload);
  const id = randomUUID();
  const companyDir = join(root, scope(input.companyId));
  const jobDir = join(companyDir, id);
  await ensurePrivateDir(root);
  await ensurePrivateDir(companyDir);
  await ensurePrivateDir(jobDir);
  let stored = blank(id, input.companyId, input.kind);
  await persist(jobDir, stored);
  stored = transition(stored, 'running', 50);
  await persist(jobDir, stored);
  const blocked = pdfWorkerGate(input.kind);
  if (blocked) {
    stored = transition(stored, 'failed', 100, { failureReason: blocked });
    await persist(jobDir, stored);
    return toRecord(stored);
  }
  try {
    const rendered = renderKind(input.kind, payload);
    if (rendered.bytes.length < 1 || !SAFE_FILE.test(rendered.filename)) throw new DocumentFactoryError('Invalid payload', 'invalid');
    const sha256 = createHash('sha256').update(rendered.bytes).digest('hex');
    await writePrivate(join(jobDir, 'output.bin'), rendered.bytes);
    stored = transition(stored, 'ready', 100, { sha256, byteLength: rendered.bytes.length, failureReason: null, mediaType: rendered.mediaType, filename: rendered.filename });
    await persist(jobDir, stored);
    return toRecord(stored);
  } catch (error) {
    stored = transition(stored, 'failed', 100, { failureReason: failureReasonFor(error), sha256: null, byteLength: null, mediaType: null, filename: null });
    await persist(jobDir, stored);
    return toRecord(stored);
  }
}

function parseStored(raw: string, companyId: string, jobId: string): StoredJob {
  let data: unknown;
  try { data = JSON.parse(raw); } catch { throw new DocumentFactoryError('Integrity check failed', 'integrity'); }
  if (!data || typeof data !== 'object') throw new DocumentFactoryError('Integrity check failed', 'integrity');
  const row = data as Record<string, unknown>;
  if (row.version !== 1 || row.submissionAuthorized !== false) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (row.id !== jobId || row.companyId !== companyId) throw new DocumentFactoryError('Job not found', 'not_found');
  if (typeof row.kind !== 'string' || row.kind.length > 80) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (row.status !== 'queued' && row.status !== 'running' && row.status !== 'ready' && row.status !== 'failed') throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (typeof row.progress !== 'number' || !Number.isInteger(row.progress) || row.progress < 0 || row.progress > 100) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (row.sha256 !== null && (typeof row.sha256 !== 'string' || !SHA256_HEX.test(row.sha256))) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (row.byteLength !== null && (typeof row.byteLength !== 'number' || !Number.isSafeInteger(row.byteLength) || row.byteLength < 0)) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (row.failureReason !== null && (typeof row.failureReason !== 'string' || !FAILURE_REASON.test(row.failureReason))) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (row.mediaType !== null && (typeof row.mediaType !== 'string' || !MEDIA_TYPES.has(row.mediaType))) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (row.filename !== null && (typeof row.filename !== 'string' || !FILE_NAMES.has(row.filename))) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  if (!Array.isArray(row.history) || row.history.length < 1 || row.history.length > 8 || row.history.some(item => item !== 'queued' && item !== 'running' && item !== 'ready' && item !== 'failed')) {
    throw new DocumentFactoryError('Integrity check failed', 'integrity');
  }
  if (row.status === 'ready' && (row.sha256 === null || row.byteLength === null || row.filename === null || row.mediaType === null)) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  return row as StoredJob;
}

async function loadStored(root: string, companyId: string, jobId: string) {
  assertRoot(root);
  assertCompanyId(companyId);
  if (!JOB_ID.test(jobId)) throw new DocumentFactoryError('Job not found', 'not_found');
  const jobDir = join(root, scope(companyId), jobId);
  const statusPath = join(jobDir, 'status.json');
  try {
    const info = await lstat(statusPath);
    if (info.isSymbolicLink() || !info.isFile()) throw new DocumentFactoryError('Job not found', 'not_found');
    if ((info.mode & 0o777) !== 0o600) throw new DocumentFactoryError('Integrity check failed', 'integrity');
    const directory = await lstat(jobDir);
    if (directory.isSymbolicLink() || !directory.isDirectory()) throw new DocumentFactoryError('Job not found', 'not_found');
    if ((directory.mode & 0o777) !== 0o700) throw new DocumentFactoryError('Integrity check failed', 'integrity');
    return { jobDir, stored: parseStored(await readFile(statusPath, 'utf8'), companyId, jobId) };
  } catch (error) {
    if (error instanceof DocumentFactoryError) throw error;
    throw new DocumentFactoryError('Job not found', 'not_found');
  }
}

async function verifiedOutput(jobDir: string, stored: StoredJob) {
  if (stored.status !== 'ready' || stored.sha256 === null || stored.byteLength === null) throw new DocumentFactoryError('Output unavailable', 'not_found');
  const outputPath = join(jobDir, 'output.bin');
  const info = await lstat(outputPath);
  if (info.isSymbolicLink() || !info.isFile() || (info.mode & 0o777) !== 0o600) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  const bytes = await readFile(outputPath);
  if (bytes.length !== stored.byteLength) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (!sameHash(stored.sha256, actual)) throw new DocumentFactoryError('Integrity check failed', 'integrity');
  return bytes;
}

export async function readDocumentFactoryJob(root: string, companyId: string, jobId: string) {
  const loaded = await loadStored(root, companyId, jobId);
  if (loaded.stored.status === 'ready') await verifiedOutput(loaded.jobDir, loaded.stored);
  return toRecord(loaded.stored);
}

export async function readDocumentFactoryOutput(root: string, companyId: string, jobId: string) {
  const loaded = await loadStored(root, companyId, jobId);
  const bytes = await verifiedOutput(loaded.jobDir, loaded.stored);
  return { job: toRecord(loaded.stored), bytes };
}
