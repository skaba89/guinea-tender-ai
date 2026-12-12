import { createHash } from 'node:crypto';
import { z } from 'zod';
import { publisherSources } from './source-registry';
import { tenderObservationSchema, type TenderObservation } from './tender-observation';

// World Bank "Procurement Notice" dataset (DS00979, CC BY 4.0). The former search API is no
// longer used: its terms exclude commercial use. The URL is built from constants and a
// country of the list below, never from a caller-supplied address.

const NOTICE_PAGE = 'https://projects.worldbank.org/en/projects-operations/procurement-detail/';
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export const PAGE_SIZE = 1000;
const MAX_PAGES = 5;

// Code and exact name, both checked on every row: Guinea, Guinea-Bissau and Papua New Guinea must not be mixed.
export const collectedCountries: Record<string, string> = {
  GN: 'Guinea', GW: 'Guinea-Bissau', SN: 'Senegal', ML: 'Mali', SL: 'Sierra Leone', LR: 'Liberia', CI: "Cote d'Ivoire",
  GM: 'Gambia, The', BF: 'Burkina Faso', BJ: 'Benin', TG: 'Togo', NE: 'Niger', MR: 'Mauritania', GH: 'Ghana',
};

const rowSchema = z.object({
  id: z.number().int().positive(),
  bid_description: z.string().nullish(),
  country_code: z.string().nullish(),
  country_name: z.string().nullish(),
  deadline_date: z.string().nullish(),
  publication_date: z.string().nullish(),
  notice_type: z.string().nullish(),
  procurement_category: z.string().nullish(),
  procurement_method: z.string().nullish(),
  project_id: z.string().nullish(),
  sector: z.string().nullish(),
  url: z.string().nullish(),
});
const pageSchema = z.object({ count: z.number().int().min(0), data: z.array(z.unknown()).max(PAGE_SIZE) });

export class PublisherError extends Error {
  constructor(readonly code: 'unavailable' | 'unexpected_format' | 'too_large' | 'incomplete') { super(code); this.name = 'PublisherError'; }
}
export type PublisherPage = { sourceUrl: string; text: string; sha256: string; fetchedAt: string; count: number; rows: unknown[] };
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export function worldBankPageUrl(country: string, sinceYear: number, page: number) {
  if (!Object.hasOwn(collectedCountries, country) || !Number.isInteger(sinceYear) || sinceYear < 2005 || sinceYear > 2100) throw new Error('Invalid collection scope');
  const query = new URLSearchParams({
    datasetId: 'DS00979', resourceId: 'RS00909', type: 'json', top: String(PAGE_SIZE), skip: String(page * PAGE_SIZE),
    filter: `country_code='${country}' and publication___calendar_year>=${sinceYear}`,
  });
  // The publisher does not decode "+" as a space.
  return `${publisherSources['world-bank'].endpoint}?${query.toString().replaceAll('+', '%20')}`;
}

async function fetchPage(sourceUrl: string, fetcher: Fetcher): Promise<PublisherPage> {
  const response = await fetcher(sourceUrl, {
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
    headers: { Accept: 'application/json', 'User-Agent': 'Tender360Africa/1.0 procurement notices' },
  }).catch(() => { throw new PublisherError('unavailable'); });
  if (!response.ok || !response.body) { await response.body?.cancel(); throw new PublisherError('unavailable'); }
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) { await response.body.cancel(); throw new PublisherError('unexpected_format'); }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (let step = await reader.read(); !step.done; step = await reader.read()) {
      total += step.value.byteLength;
      if (total > MAX_RESPONSE_BYTES) { await reader.cancel(); throw new PublisherError('too_large'); }
      chunks.push(step.value);
    }
  } catch (error) { throw error instanceof PublisherError ? error : new PublisherError('unavailable'); }
  finally { reader.releaseLock(); }

  const bytes = Buffer.concat(chunks);
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    const page = pageSchema.parse(JSON.parse(text.replace(/^﻿/, '')));
    return { sourceUrl, text, sha256: createHash('sha256').update(bytes).digest('hex'), fetchedAt: new Date().toISOString(), count: page.count, rows: page.data };
  } catch { throw new PublisherError('unexpected_format'); }
}

/** Every page for one country. Fails as a whole when the publisher's total does not match, so that a missing notice is never guessed. */
export async function fetchCountryNotices(country: string, sinceYear: number, fetcher: Fetcher = fetch, pause: () => Promise<void> = () => new Promise(resolve => setTimeout(resolve, 2_000))) {
  const pages = [await fetchPage(worldBankPageUrl(country, sinceYear, 0), fetcher)];
  while (pages.length * PAGE_SIZE < pages[0].count && pages.length < MAX_PAGES) {
    await pause();
    pages.push(await fetchPage(worldBankPageUrl(country, sinceYear, pages.length), fetcher));
  }
  if (pages.reduce((sum, page) => sum + page.rows.length, 0) !== pages[0].count) throw new PublisherError('incomplete');
  return pages;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function calendarDay(value: string | null | undefined) {
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(value?.trim() ?? '');
  const month = match ? MONTHS.indexOf(match[2].toLowerCase()) + 1 : 0;
  if (!match || month === 0) return null;
  const day = `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(day) ? day : null;
}

function statusOf(noticeType: string, deadlineAt: string | null, fetchedAt: string): TenderObservation['status'] {
  const type = noticeType.toLowerCase();
  if (type.includes('cancel')) return 'cancelled';
  if (type.includes('award')) return 'closed';
  // A general notice announces future tenders; nothing can be submitted to it.
  if (type.includes('general procurement') || !deadlineAt) return 'unknown';
  return Date.parse(deadlineAt) < Date.parse(fetchedAt) ? 'closed' : 'open';
}

export type NoticeSkip = { id: string; reason: 'invalid_row' | 'duplicate' | 'other_country' | 'missing_title' };

export function normalizeWorldBankNotices(rows: readonly unknown[], country: string, fetchedAt: string, provenance: TenderObservation['provenance']) {
  const records: TenderObservation[] = [], skipped: NoticeSkip[] = [], seen = new Set<string>();
  for (const value of rows) {
    const parsed = rowSchema.safeParse(value);
    if (!parsed.success) { skipped.push({ id: 'unknown', reason: 'invalid_row' }); continue; }
    const row = parsed.data, reference = `OP${String(row.id).padStart(8, '0')}`;
    if (seen.has(reference)) { skipped.push({ id: reference, reason: 'duplicate' }); continue; }
    if (row.country_code !== country || row.country_name !== collectedCountries[country]) { skipped.push({ id: reference, reason: 'other_country' }); continue; }
    const title = row.bid_description?.replace(/\s+/gu, ' ').trim().slice(0, 1000);
    if (!title) { skipped.push({ id: reference, reason: 'missing_title' }); continue; }

    const noticeType = row.notice_type?.trim() || 'Type non précisé';
    const published = calendarDay(row.publication_date), deadline = calendarDay(row.deadline_date);
    // On an award, the publisher repeats the publication date: it is not a submission deadline.
    const biddable = !noticeType.toLowerCase().includes('award');
    const deadlineAt = biddable && deadline && (!published || deadline >= published) ? `${deadline}T23:59:59Z` : null;
    const projectId = row.project_id?.trim() || undefined;
    const sectors = [...new Set((row.sector ?? '').split(';').map(item => item.trim()).filter(Boolean))].slice(0, 20);
    const record = tenderObservationSchema.safeParse({
      sourceId: 'world-bank', externalReference: reference, title,
      issuer: projectId ? `Projet ${projectId} financé par la Banque mondiale` : 'Projet financé par la Banque mondiale',
      sourceUrl: NOTICE_PAGE + reference, country, fetchedAt,
      publishedAt: published ? `${published}T00:00:00Z` : null, deadlineAt,
      status: statusOf(noticeType, deadlineAt, fetchedAt), provenance,
      details: {
        noticeType, category: row.procurement_category?.trim() || undefined, method: row.procurement_method?.replace(/\s+/gu, ' ').trim() || undefined,
        projectId, sectors: sectors.length > 0 ? sectors : undefined, deadlinePrecision: deadlineAt ? 'day' : undefined,
      },
    });
    if (!record.success) { skipped.push({ id: reference, reason: 'invalid_row' }); continue; }
    seen.add(reference);
    records.push(record.data);
  }
  return { records, skipped };
}
