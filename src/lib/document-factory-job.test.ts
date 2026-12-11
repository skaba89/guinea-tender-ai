/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { chmod, lstat, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  PDF_WORKER_NOT_INVOKED,
  createDocumentFactoryJob,
  pdfWorkerGate,
  readDocumentFactoryJob,
  readDocumentFactoryOutput,
  stripInternalCommercialKeys,
  type DocumentFactoryPayload,
} from './document-factory-job';

const company = 'company-a';
const draftPayload: DocumentFactoryPayload = {
  title: 'Mémoire technique',
  requirements: [{ id: 'R', title: 'Experience', contentIds: ['E'] }],
  library: [{ id: 'E', text: 'Approved reference', approved: true }],
};

async function privateRoot() {
  return mkdtemp(join(tmpdir(), 'document-factory-'));
}

async function assertModes(root: string) {
  expect((await lstat(root)).mode & 0o777).toBe(0o700);
  async function walk(dir: string) {
    for (const name of await readdir(dir)) {
      const path = join(dir, name);
      const info = await lstat(path);
      expect(info.isSymbolicLink()).toBe(false);
      if (info.isDirectory()) {
        expect(info.mode & 0o777).toBe(0o700);
        await walk(path);
      } else {
        expect(info.mode & 0o777).toBe(0o600);
      }
    }
  }
  await walk(root);
}

function zipEntries(zip: Buffer) {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  while (offset + 30 <= zip.length && zip.readUInt32LE(offset) === 0x04034b50) {
    const nameLength = zip.readUInt16LE(offset + 26);
    const size = zip.readUInt32LE(offset + 18);
    const name = zip.subarray(offset + 30, offset + 30 + nameLength).toString();
    entries.set(name, inflateRawSync(zip.subarray(offset + 30 + nameLength, offset + 30 + nameLength + size)));
    offset += 30 + nameLength + size;
  }
  return entries;
}

function flattenedText(bytes: Buffer): string {
  if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50) {
    return [...zipEntries(bytes).values()].map(part => flattenedText(part)).join('\n');
  }
  return bytes.toString('utf8');
}

function digest(job: { sha256: string | null; byteLength: number | null }) {
  if (job.sha256 === null || job.byteLength === null) throw new Error('missing digest');
  return job as { sha256: string; byteLength: number };
}

function collectKeys(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, found);
    return found;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      found.push(key);
      collectKeys(child, found);
    }
  }
  return found;
}

test('docx and xlsx jobs store non-empty bytes whose hash matches after a reread', async () => {
  const root = await privateRoot();
  try {
    const docx = await createDocumentFactoryJob(root, { companyId: company, kind: 'memoir_docx', payload: draftPayload });
    expect(docx.status).toBe('ready');
    expect(docx.progress).toBe(100);
    expect(docx.submissionAuthorized).toBe(false);
    expect(docx.history).toEqual(['queued', 'running', 'ready']);
    const docxDigest = digest(docx);
    expect(docxDigest.byteLength).toBeGreaterThan(0);
    const output = await readDocumentFactoryOutput(root, company, docx.id);
    expect(output.bytes.length).toBe(docxDigest.byteLength);
    expect(output.bytes.readUInt32LE(0)).toBe(0x04034b50);
    expect(createHash('sha256').update(output.bytes).digest('hex')).toBe(docxDigest.sha256);
    const reread = await readDocumentFactoryJob(root, company, docx.id);
    expect(reread).toEqual(docx);

    const xlsx = await createDocumentFactoryJob(root, {
      companyId: company,
      kind: 'financial_xlsx',
      payload: { currency: 'GNF', lines: [{ id: 'L1', quantity: 2, unitPriceMinor: 100, unitCostMinor: 40 }] },
    });
    const sheet = await readDocumentFactoryOutput(root, company, xlsx.id);
    expect(sheet.bytes.length).toBeGreaterThan(0);
    expect(createHash('sha256').update(sheet.bytes).digest('hex')).toBe(digest(xlsx).sha256);
    expect(xlsx.submissionAuthorized).toBe(false);
    await assertModes(root);

    const outputPath = await findJobFile(root, docx.id, 'output.bin');
    const tampered = await readFile(outputPath);
    tampered[tampered.length - 1] ^= 0xff;
    await writeFile(outputPath, tampered);
    await chmod(outputPath, 0o600);
    await expect(readDocumentFactoryOutput(root, company, docx.id)).rejects.toThrow('Integrity check failed');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a job stored for one company is not readable by another', async () => {
  const root = await privateRoot();
  try {
    const job = await createDocumentFactoryJob(root, { companyId: company, kind: 'memoir_docx', payload: draftPayload });
    await expect(readDocumentFactoryJob(root, 'company-b', job.id)).rejects.toThrow('Job not found');
    await expect(readDocumentFactoryOutput(root, 'company-b', job.id)).rejects.toThrow('Job not found');
    expect((await readDocumentFactoryJob(root, company, job.id)).sha256).toBe(job.sha256);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('zip packaging strips internal cost and margin keys', async () => {
  const root = await privateRoot();
  const payload: DocumentFactoryPayload = {
    ...draftPayload,
    currency: 'GNF',
    lines: [{ id: 'L1', quantity: 2, unitPriceMinor: 100, unitCostMinor: 40, cost: 999, margin: 88, coutInterne: 77, marge: 66 }],
    dossierRequirements: [{ id: 'A1', title: 'Attestation', mandatory: true, section: 'administrative', evidenceId: 'E1' }],
    inventoryComplete: true,
    notes: { label: 'public', cost: 1, margin: 2, coutInterne: 3, marge: 4, detail: { ok: true, marge: 5, keep: 'yes' } },
  };
  try {
    const stripped = stripInternalCommercialKeys(payload) as { notes: { label?: string; cost?: unknown; detail?: { marge?: unknown; keep?: string } } };
    expect(stripped.notes.cost).toBeUndefined();
    expect(stripped.notes.detail?.marge).toBeUndefined();
    expect(stripped.notes.detail?.keep).toBe('yes');
    const job = await createDocumentFactoryJob(root, { companyId: company, kind: 'zip_package', payload });
    expect(job.status).toBe('ready');
    expect(job.submissionAuthorized).toBe(false);
    const { bytes } = await readDocumentFactoryOutput(root, company, job.id);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(digest(job).sha256);
    const entries = zipEntries(bytes);
    expect([...entries.keys()]).toEqual(expect.arrayContaining(['proposal.docx', 'financial.xlsx', 'administrative-manifest.json', 'compliance.csv', 'factory-payload.json', 'manifest.json']));
    expect(JSON.parse(entries.get('manifest.json')!.toString()).submissionAuthorized).toBe(false);
    const snapshot = JSON.parse(entries.get('factory-payload.json')!.toString()) as { notes: { label: string; detail: { keep: string } }; lines: { unitPriceMinor: number }[]; submissionAuthorized: boolean };
    expect(snapshot.submissionAuthorized).toBe(false);
    expect(snapshot.notes.label).toBe('public');
    expect(snapshot.notes.detail.keep).toBe('yes');
    expect(snapshot.lines[0].unitPriceMinor).toBe(100);
    const keys = new Set(collectKeys(snapshot));
    for (const key of ['cost', 'margin', 'coutInterne', 'marge', 'unitCostMinor']) expect(keys.has(key)).toBe(false);
    const packed = flattenedText(bytes);
    expect(packed).not.toMatch(/"cost"|"margin"|"coutInterne"|"marge"|"unitCostMinor"/);
    expect(packed).not.toContain('<v>999</v>');
    expect(packed).not.toContain('<v>40</v>');
    expect(packed).toContain('<v>200</v>');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('letter, checklist, and administrative manifest stay unauthorized drafts', async () => {
  const root = await privateRoot();
  const dossier = { dossierRequirements: [{ id: 'A1', title: 'Attestation', mandatory: true, section: 'administrative' as const, evidenceId: 'E1' }], inventoryComplete: true };
  try {
    const letter = await createDocumentFactoryJob(root, { companyId: company, kind: 'submission_letter_docx', payload: draftPayload });
    expect(letter.status).toBe('ready');
    expect(letter.filename).toBe('lettre-de-soumission.docx');
    expect(letter.submissionAuthorized).toBe(false);
    expect(digest(letter).byteLength).toBeGreaterThan(0);
    const manifest = await createDocumentFactoryJob(root, { companyId: company, kind: 'administrative_manifest', payload: dossier });
    const manifestBytes = await readDocumentFactoryOutput(root, company, manifest.id);
    expect(JSON.parse(manifestBytes.bytes.toString()).submissionAuthorized).toBe(false);
    const csv = await createDocumentFactoryJob(root, { companyId: company, kind: 'compliance_csv', payload: dossier });
    const csvBytes = await readDocumentFactoryOutput(root, company, csv.id);
    expect(csvBytes.bytes.toString()).toContain('A1');
    expect(csv.submissionAuthorized).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('pdf kind fails closed without launching a renderer', async () => {
  const reason = pdfWorkerGate('proposal_pdf');
  expect(reason).toBe(PDF_WORKER_NOT_INVOKED);
  expect(pdfWorkerGate('memoir_docx')).toBeNull();
  const source = await readFile(fileURLToPath(new URL('./document-factory-job.ts', import.meta.url)), 'utf8');
  expect(source.includes('child_process')).toBe(false);
  expect(source.includes('puppeteer')).toBe(false);
  expect(source.includes('playwright')).toBe(false);
  expect(source.includes('weasyprint')).toBe(false);
  expect(source.includes('chromium')).toBe(false);
  const root = await privateRoot();
  try {
    const job = await createDocumentFactoryJob(root, { companyId: company, kind: 'proposal_pdf', payload: draftPayload });
    expect(job.status).toBe('failed');
    expect(job.failureReason).toBe(PDF_WORKER_NOT_INVOKED);
    expect(job.submissionAuthorized).toBe(false);
    expect(job.sha256).toBeNull();
    expect(job.byteLength).toBeNull();
    expect(job.history).toEqual(['queued', 'running', 'failed']);
    await expect(readDocumentFactoryOutput(root, company, job.id)).rejects.toThrow('Output unavailable');
    const names: string[] = [];
    async function walk(dir: string) {
      for (const name of await readdir(dir)) {
        const path = join(dir, name);
        names.push(name);
        if ((await lstat(path)).isDirectory()) await walk(path);
      }
    }
    await walk(root);
    expect(names).not.toContain('output.bin');
    const persisted = await readDocumentFactoryJob(root, company, job.id);
    expect(persisted.failureReason).toBe(PDF_WORKER_NOT_INVOKED);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

async function findJobFile(root: string, jobId: string, name: string) {
  async function walk(dir: string): Promise<string | null> {
    for (const entry of await readdir(dir)) {
      const path = join(dir, entry);
      if (!(await lstat(path)).isDirectory()) continue;
      if (entry === jobId) return join(path, name);
      const found = await walk(path);
      if (found) return found;
    }
    return null;
  }
  const found = await walk(root);
  if (!found) throw new Error('missing file');
  return found;
}
