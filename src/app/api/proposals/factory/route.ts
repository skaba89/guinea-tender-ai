import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { resolveRequestSession } from '@/lib/session-http';
import { authorizeCompany } from '@/lib/company-authorization';
import { readBoundedJson, RequestBodyError } from '@/lib/bounded-json';
import {
  DocumentFactoryError,
  createDocumentFactoryJob,
  pdfWorkerGate,
  readDocumentFactoryJob,
  readDocumentFactoryOutput,
  resolveDocumentFactoryRoot,
  type DocumentFactoryJobRecord,
  type DocumentFactoryKind,
  type DocumentFactoryPayload,
} from '@/lib/document-factory-job';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const id = z.string().trim().min(1).max(200);
const money = z.number().int().nonnegative().max(999999999999999);
const kindSchema = z.enum([
  'memoir_docx',
  'financial_xlsx',
  'compliance_csv',
  'submission_letter_docx',
  'administrative_manifest',
  'zip_package',
  'proposal_pdf',
]);
const requirement = z.object({
  id,
  title: z.string().trim().min(1).max(500),
  contentIds: z.array(id).max(30),
}).strict();
const libraryItem = z.object({
  id,
  text: z.string().trim().min(1).max(8000),
  approved: z.boolean(),
}).strict();
const line = z.object({
  id,
  quantity: z.number().int().positive().max(999999999999999),
  unitPriceMinor: money,
  unitCostMinor: money.optional(),
  cost: z.unknown().optional(),
  margin: z.unknown().optional(),
  coutInterne: z.unknown().optional(),
  marge: z.unknown().optional(),
}).strict();
const dossierRequirement = z.object({
  id,
  title: z.string().trim().min(1).max(500),
  mandatory: z.boolean(),
  section: z.enum(['administrative', 'technical', 'financial']),
  evidenceId: z.string().trim().min(1).max(200).optional(),
}).strict();
const payloadSchema = z.object({
  title: z.string().trim().min(1).max(500).optional(),
  requirements: z.array(requirement).min(1).max(300).optional(),
  library: z.array(libraryItem).max(500).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  lines: z.array(line).min(1).max(300).optional(),
  dossierRequirements: z.array(dossierRequirement).max(300).optional(),
  inventoryComplete: z.boolean().optional(),
  notes: z.unknown().optional(),
}).strict();
const createSchema = z.object({
  companyId: id,
  kind: kindSchema,
  payload: payloadSchema.optional(),
}).strict();
const querySchema = z.object({
  companyId: id,
  jobId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
  download: z.enum(['1', 'true']).optional(),
}).strict();

function sameOrigin(request: NextRequest) {
  if (!process.env.APP_ORIGIN || request.headers.get('origin') !== process.env.APP_ORIGIN) return false;
  const site = request.headers.get('sec-fetch-site');
  if (site !== null && site.toLowerCase() !== 'same-origin' && site.toLowerCase() !== 'none') return false;
  return true;
}

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json({ ...body, submissionAuthorized: false }, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Submission-Authorized': 'false' },
  });
}

function present(job: DocumentFactoryJobRecord) {
  return {
    jobId: job.id,
    companyId: job.companyId,
    kind: job.kind,
    status: job.status,
    progress: job.progress,
    sha256: job.sha256,
    byteLength: job.byteLength,
    failureReason: job.failureReason,
    filename: job.filename,
    mediaType: job.mediaType,
  };
}

function payloadReady(kind: DocumentFactoryKind, payload: DocumentFactoryPayload) {
  if (payload.lines?.length && !payload.currency) return false;
  if (payload.dossierRequirements?.length && typeof payload.inventoryComplete !== 'boolean') return false;
  if (pdfWorkerGate(kind)) return true;
  if (kind === 'memoir_docx' || kind === 'submission_letter_docx') return Boolean(payload.requirements?.length);
  if (kind === 'financial_xlsx') return Boolean(payload.currency && payload.lines?.length);
  if (kind === 'compliance_csv' || kind === 'administrative_manifest') return Boolean(payload.dossierRequirements?.length);
  if (kind === 'zip_package') return Boolean(payload.requirements?.length || payload.lines?.length || payload.dossierRequirements?.length);
  return false;
}

function httpStatus(error: DocumentFactoryError) {
  if (error.code === 'unavailable') return 503;
  if (error.code === 'integrity') return 500;
  if (error.code === 'not_found') return 404;
  if (error.code === 'forbidden') return 403;
  return 400;
}

function httpMessage(error: DocumentFactoryError) {
  if (error.code === 'not_found') return 'Job not found';
  if (error.code === 'forbidden') return 'Forbidden';
  if (error.code === 'invalid') return 'Invalid document job';
  return 'Document factory unavailable';
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return reply({ error: 'Forbidden' }, 403);
    const session = await resolveRequestSession(db, request);
    if (!session) return reply({ error: 'Unauthorized' }, 401);
    const parsed = createSchema.safeParse(await readBoundedJson(request, 512 * 1024));
    if (!parsed.success) return reply({ error: 'Invalid document job' }, 400);
    const payload = parsed.data.payload ?? {};
    if (!await authorizeCompany(db, session.userId, parsed.data.companyId, 'bid:write')) return reply({ error: 'Forbidden' }, 403);
    if (!payloadReady(parsed.data.kind, payload)) return reply({ error: 'Invalid document job' }, 400);
    const root = resolveDocumentFactoryRoot();
    if (!root) return reply({ error: 'Document factory unavailable' }, 503);
    const job = await createDocumentFactoryJob(root, { companyId: parsed.data.companyId, kind: parsed.data.kind, payload });
    return reply(present(job));
  } catch (error) {
    if (error instanceof RequestBodyError) return reply({ error: error.message }, error.status);
    if (error instanceof DocumentFactoryError) return reply({ error: httpMessage(error) }, httpStatus(error));
    return reply({ error: 'Document factory unavailable' }, 500);
  }
}

export async function GET(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return reply({ error: 'Forbidden' }, 403);
    const session = await resolveRequestSession(db, request);
    if (!session) return reply({ error: 'Unauthorized' }, 401);
    const parsed = querySchema.safeParse({
      companyId: request.nextUrl.searchParams.get('companyId'),
      jobId: request.nextUrl.searchParams.get('jobId'),
      download: request.nextUrl.searchParams.get('download') ?? undefined,
    });
    if (!parsed.success) return reply({ error: 'Invalid document job' }, 400);
    if (!await authorizeCompany(db, session.userId, parsed.data.companyId, 'bid:write')) return reply({ error: 'Forbidden' }, 403);
    const root = resolveDocumentFactoryRoot();
    if (!root) return reply({ error: 'Document factory unavailable' }, 503);
    const job = await readDocumentFactoryJob(root, parsed.data.companyId, parsed.data.jobId);
    if (!parsed.data.download) return reply(present(job));
    if (job.status !== 'ready') return reply(present(job), 409);
    const output = await readDocumentFactoryOutput(root, parsed.data.companyId, parsed.data.jobId);
    return new NextResponse(new Uint8Array(output.bytes), {
      headers: {
        'Content-Type': output.job.mediaType ?? 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${output.job.filename ?? 'document.bin'}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Submission-Authorized': 'false',
      },
    });
  } catch (error) {
    if (error instanceof DocumentFactoryError) return reply({ error: httpMessage(error) }, httpStatus(error));
    return reply({ error: 'Document factory unavailable' }, 500);
  }
}
