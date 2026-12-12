import { z } from 'zod';
import { readBoundedJson, RequestBodyError } from './bounded-json';

export const MAX_DAO_PDF_BYTES = 5 * 1024 * 1024;
const MAX_UPLOAD_BYTES = MAX_DAO_PDF_BYTES + 16 * 1024;
const MAX_RESPONSE_BYTES = 512 * 1024;
const MIN_OCR_CONFIDENCE = 75;
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ocrSchema = z.object({
  mime_type: z.literal('application/pdf'),
  pages: z.array(z.object({
    number: z.number().int().min(1).max(50),
    text: z.string().max(80_000),
    method: z.enum(['text_layer', 'tesseract', 'paddleocr']),
    confidence: z.number().min(0).max(100).nullish(),
  })).min(1).max(50),
  warnings: z.array(z.string().max(100)).max(100).default([]),
});
type DaoOcrPage = Omit<z.infer<typeof ocrSchema>['pages'][number], 'number' | 'confidence'> & {
  page: number;
  confidence: number | null;
};
type ReviewReason = 'gateway_warning' | 'text_missing' | 'ocr_confidence_missing' | 'ocr_confidence_low';

export class DaoOcrError extends Error {
  constructor(readonly status: 413 | 422 | 429 | 502 | 503, message: string) {
    super(message);
  }
}

export async function readDaoPdf(request: Request) {
  const contentType = request.headers.get('content-type');
  if (contentType?.split(';')[0].trim().toLowerCase() !== 'multipart/form-data') {
    throw new RequestBodyError(415, 'Expected multipart PDF');
  }
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_UPLOAD_BYTES)) {
    throw new RequestBodyError(413, 'PDF too large');
  }
  if (!request.body) throw new RequestBodyError(400, 'Missing PDF');

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  let body: FormData;
  try {
    for (let item = await reader.read(); !item.done; item = await reader.read()) {
      length += item.value.byteLength;
      if (length > MAX_UPLOAD_BYTES) {
        await reader.cancel();
        throw new RequestBodyError(413, 'PDF too large');
      }
      chunks.push(item.value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    body = await new Response(bytes, { headers: { 'Content-Type': contentType } }).formData();
  } catch (error) {
    if (error instanceof RequestBodyError) throw error;
    throw new RequestBodyError(400, 'Invalid multipart PDF');
  } finally {
    reader.releaseLock();
  }

  const companyId = body.get('companyId');
  const file = body.get('file');
  const keys = [...body.keys()];
  const optionalId = (name: string) => {
    const value = body.get(name);
    if (value === null) return null;
    if (typeof value !== 'string' || !value.trim() || value.length > 200) throw new RequestBodyError(400, 'Invalid DAO upload');
    return value.trim();
  };
  if (typeof companyId !== 'string' || !companyId.trim() || companyId.length > 200 ||
      typeof file === 'string' || file === null || new Set(keys).size !== keys.length ||
      keys.some(key => !['companyId', 'file', 'bidDraftId', 'analysisId', 'manual'].includes(key))) {
    throw new RequestBodyError(400, 'Invalid DAO upload');
  }
  if (file.size > MAX_DAO_PDF_BYTES) throw new RequestBodyError(413, 'PDF too large');
  const magic = new Uint8Array(await file.slice(0, PDF_MAGIC.length).arrayBuffer());
  if (!PDF_MAGIC.every((byte, position) => magic[position] === byte)) {
    throw new RequestBodyError(415, 'Expected a PDF document');
  }
  return { companyId: companyId.trim(), file, bidDraftId: optionalId('bidDraftId'), analysisId: optionalId('analysisId'), manual: body.get('manual') === 'true' };
}

export function daoGatewayOcrEnabled() {
  return process.env.ENABLE_DAO_GATEWAY_OCR === 'true';
}

export function interpretDaoOcr(payload: unknown) {
  const result = ocrSchema.parse(payload);
  const ordered = result.pages.sort((left, right) => left.number - right.number);
  if (ordered.some((page, index) => page.number !== index + 1)) {
    throw new DaoOcrError(502, 'Invalid Gateway OCR page sequence');
  }

  const warnedPages = new Set<number>();
  let documentWarning = false;
  for (const warning of result.warnings) {
    const match = /^page (\d+):/i.exec(warning);
    if (match && Number(match[1]) >= 1 && Number(match[1]) <= ordered.length) {
      warnedPages.add(Number(match[1]));
    } else {
      documentWarning = true;
    }
  }

  const pages: DaoOcrPage[] = [];
  const unresolvedPages: (DaoOcrPage & { reason: ReviewReason })[] = [];
  for (const page of ordered) {
    const output = { page: page.number, text: page.text, method: page.method, confidence: page.confidence ?? null };
    let reason: ReviewReason | null = null;
    if (documentWarning || warnedPages.has(page.number)) reason = 'gateway_warning';
    else if (!page.text.trim()) reason = 'text_missing';
    else if (page.method !== 'text_layer') {
      if (page.confidence == null) reason = 'ocr_confidence_missing';
      else if (page.confidence < MIN_OCR_CONFIDENCE) reason = 'ocr_confidence_low';
    }
    if (reason) unresolvedPages.push({ ...output, reason });
    else pages.push(output);
  }
  return {
    pages,
    unresolvedPages,
    warnings: result.warnings,
    inventoryComplete: false as const,
    requiresHumanReview: true as const,
  };
}

export async function extractDaoWithGateway(file: Blob) {
  const key = process.env.DAO_GATEWAY_OCR_KEY;
  let endpoint: URL;
  try {
    endpoint = new URL(process.env.DAO_GATEWAY_OCR_URL ?? '');
    if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password ||
        endpoint.search || endpoint.hash || endpoint.pathname !== '/' ||
        !key || key.length < 32 || /[\s\u0000-\u001f]/u.test(key)) throw new Error();
  } catch {
    throw new DaoOcrError(503, 'Gateway OCR unavailable');
  }
  endpoint.pathname = '/v1/documents/extract';
  const upload = new FormData();
  upload.set('file', new Blob([file], { type: 'application/pdf' }), 'dao.pdf');
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      body: upload,
      redirect: 'error',
      cache: 'no-store',
      // The Gateway stops by itself after 180 s; a scan needs about 20 s a page on a loaded server.
      signal: AbortSignal.timeout(185_000),
    });
  } catch {
    throw new DaoOcrError(503, 'Gateway OCR unavailable');
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 413) throw new DaoOcrError(413, 'PDF too large');
    if (response.status === 422) throw new DaoOcrError(422, 'Unusable PDF');
    if (response.status === 429) throw new DaoOcrError(429, 'Gateway OCR busy');
    throw new DaoOcrError(503, 'Gateway OCR unavailable');
  }
  try {
    return interpretDaoOcr(await readBoundedJson(response, MAX_RESPONSE_BYTES));
  } catch (error) {
    if (error instanceof DaoOcrError) throw error;
    throw new DaoOcrError(502, 'Invalid Gateway OCR response');
  }
}
