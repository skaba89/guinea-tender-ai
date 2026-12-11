import { createHash } from 'node:crypto';
import { tenderObservationSchema, type TenderObservation } from './tender-observation';

// Fixed World Bank procurement-notices search. No caller-supplied URL.
export const WORLD_BANK_GUINEA_NOTICES_URL =
  'https://search.worldbank.org/api/v2/procnotices?format=json&rows=100&qterm=%22Guinea%22&fl=id,notice_type,noticedate,notice_status,project_ctry_name,project_name,bid_reference_no,bid_description,submission_date';

const NOTICE_PAGE = 'https://projects.worldbank.org/en/projects-operations/procurement-detail/';
const MONTHS: Record<string, string> = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

// Exact English names only. Papua New Guinea and Guinea-Bissau must not become GN.
const COUNTRY_CODES: Record<string, string> = {
  Guinea: 'GN',
  'Guinea-Bissau': 'GW',
  'Papua New Guinea': 'PG',
  Senegal: 'SN',
  Mali: 'ML',
  'Sierra Leone': 'SL',
  Liberia: 'LR',
  'Burkina Faso': 'BF',
  "Cote d'Ivoire": 'CI',
  "Côte d'Ivoire": 'CI',
  Ghana: 'GH',
  Nigeria: 'NG',
  Niger: 'NE',
  Benin: 'BJ',
  Togo: 'TG',
  Gambia: 'GM',
  'The Gambia': 'GM',
};

export type NoticeSkip = { id: string; reason: string };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function noticedateToIso(value: string) {
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(value);
  if (!match) return null;
  const month = MONTHS[match[2]];
  if (!month) return null;
  const day = match[1].padStart(2, '0');
  const iso = `${match[3]}-${month}-${day}T00:00:00Z`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

function deadlineToIso(value: string) {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString();
}

function noticeStatus(noticeType: string, noticeStatusText: string, deadlineAt: string | null, fetchedAt: string): TenderObservation['status'] {
  const type = noticeType.toLowerCase();
  const status = noticeStatusText.toLowerCase();
  if (status.includes('cancel') || type.includes('cancel')) return 'cancelled';
  if (type.includes('award')) return 'closed';
  if (deadlineAt && Date.parse(deadlineAt) < Date.parse(fetchedAt)) return 'closed';
  if (type.includes('request for') || type.includes('invitation') || type.includes('procurement notice') || type.includes('expression of interest')) return 'open';
  return 'unknown';
}

export function sha256Text(textBody: string) {
  return createHash('sha256').update(textBody).digest('hex');
}

// Parser for an already downloaded World Bank payload. Provenance is chosen by the caller.
// Only collectWorldBankGuinea may pass verified_source, and only after a live fetch of the fixed URL.
export function normalizeWorldBankNotices(raw: string, fetchedAt: string, provenance: TenderObservation['provenance'], expectedSha256: string) {
  if (sha256Text(raw) !== expectedSha256) throw new Error('Publisher payload fingerprint mismatch');
  if (!Number.isFinite(Date.parse(fetchedAt))) throw new Error('Invalid fetch time');
  let parsed: unknown;
  try { parsed = JSON.parse(raw.replace(/^\uFEFF/, '')); }
  catch { throw new Error('Malformed World Bank JSON'); }
  const root = asRecord(parsed);
  const rows = root && Array.isArray(root.procnotices) ? root.procnotices : null;
  if (!rows) throw new Error('Unexpected World Bank payload');
  if (rows.length > 500) throw new Error('World Bank payload exceeds limit');

  const records: TenderObservation[] = [];
  const skipped: NoticeSkip[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const item = asRecord(row);
    const id = text(item?.id, 80);
    if (!item || !/^[A-Za-z0-9_-]+$/.test(id)) { skipped.push({ id: id || 'unknown', reason: 'invalid_identity' }); continue; }
    if (seen.has(id)) { skipped.push({ id, reason: 'duplicate' }); continue; }
    const countryName = text(item.project_ctry_name, 120);
    const country = COUNTRY_CODES[countryName];
    if (!country) { skipped.push({ id, reason: 'unknown_country' }); continue; }
    const project = text(item.project_name, 400);
    const description = text(item.bid_description, 500);
    const reference = text(item.bid_reference_no, 120);
    const title = [project, description].filter(Boolean).join(' — ') + (reference ? ` (${reference})` : '');
    if (!title.trim()) { skipped.push({ id, reason: 'missing_title' }); continue; }
    const publishedAt = noticedateToIso(text(item.noticedate, 40));
    let deadlineAt = deadlineToIso(text(item.submission_date, 40));
    if (publishedAt && deadlineAt && Date.parse(deadlineAt) < Date.parse(publishedAt)) deadlineAt = null;
    const status = noticeStatus(text(item.notice_type, 120), text(item.notice_status, 80), deadlineAt, fetchedAt);
    const candidate = {
      sourceId: 'world-bank',
      externalReference: id,
      title: title.slice(0, 1000),
      issuer: 'World Bank',
      sourceUrl: `${NOTICE_PAGE}${id}`,
      country,
      fetchedAt,
      publishedAt,
      deadlineAt,
      status,
      provenance,
    };
    const checked = tenderObservationSchema.safeParse(candidate);
    if (!checked.success) { skipped.push({ id, reason: 'schema' }); continue; }
    seen.add(id);
    records.push(checked.data);
  }
  return {
    records,
    skipped,
    publisher: 'world-bank' as const,
    synthetic: provenance !== 'verified_source',
  };
}

export async function collectWorldBankGuinea(fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetcher(WORLD_BANK_GUINEA_NOTICES_URL, {
      redirect: 'error',
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Tender360Africa/0.1 procurement research' },
    });
    if (!response.ok || !response.body) throw new Error('World Bank unavailable');
    const mime = response.headers.get('content-type')?.toLowerCase() ?? '';
    // This publisher returns JSON with a text/plain content type.
    if (!mime.includes('json') && !mime.startsWith('text/plain')) throw new Error('Unexpected World Bank format');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        total += step.value.byteLength;
        if (total > 2 * 1024 * 1024) { await reader.cancel(); throw new Error('World Bank response exceeds limit'); }
        chunks.push(step.value);
      }
    } finally { reader.releaseLock(); }
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    const fetchedAt = new Date().toISOString();
    return normalizeWorldBankNotices(raw, fetchedAt, 'verified_source', sha256Text(raw));
  } finally { clearTimeout(timeout); }
}
