/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { CompanyProfile } from './company-profile';
import { rankOpportunities } from './opportunity-ranking';
import { fetchCountryNotices, normalizeWorldBankNotices, PublisherError, worldBankPageUrl } from './world-bank-notices';

const fetchedAt = '2026-12-11T22:00:00.000Z';
const row = (id: number, patch: Record<string, unknown> = {}) => ({
  id, bid_description: `Fixture ${id}`, country_code: 'GN', country_name: 'Guinea', deadline_date: '30-Dec-2026', publication_date: '01-Dec-2026',
  notice_type: 'Request for Expression of Interest', procurement_category: 'Works', procurement_method: 'Request for Proposals', project_id: 'P000001', sector: 'Sanitation;Water Supply;Sanitation', url: null, ...patch,
});
const answer = (body: unknown, type = 'application/json') => new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'content-type': type } });
const noPause = async () => {};
async function code(work: Promise<unknown>) {
  try { await work; return 'accepted'; } catch (error) { return error instanceof PublisherError ? error.code : String(error); }
}

test('rows of another country, duplicates and untitled rows are refused', () => {
  const { records, skipped } = normalizeWorldBankNotices([
    row(1), row(1), row(2, { country_code: 'PG', country_name: 'Papua New Guinea' }), row(3, { country_code: 'GW', country_name: 'Guinea-Bissau' }),
    row(4, { country_code: null, country_name: 'Western and Central Africa' }), row(5, { country_name: 'Guinea-Bissau' }), row(6, { bid_description: '  ' }), { id: 'x' },
  ], 'GN', fetchedAt, 'demo');
  expect(records.map(record => record.externalReference)).toEqual(['OP00000001']);
  expect(skipped.map(item => item.reason)).toEqual(['duplicate', 'other_country', 'other_country', 'other_country', 'other_country', 'missing_title', 'invalid_row']);
});

test('status and deadline follow what the publisher states, without invention', () => {
  const status = (patch: Record<string, unknown>) => normalizeWorldBankNotices([row(1, patch)], 'GN', fetchedAt, 'demo').records[0];
  expect(status({})).toMatchObject({ status: 'open', deadlineAt: '2026-12-30T23:59:59Z', details: { deadlinePrecision: 'day', sectors: ['Sanitation', 'Water Supply'] }, sourceUrl: 'https://projects.worldbank.org/en/projects-operations/procurement-detail/OP00000001' });
  // Closing day itself: still open, the hour is unknown.
  expect(status({ deadline_date: '11-Dec-2026' }).status).toBe('open');
  expect(status({ deadline_date: '10-Dec-2026' }).status).toBe('closed');
  expect(status({ deadline_date: '30-Feb-2027' })).toMatchObject({ status: 'unknown', deadlineAt: null });
  expect(status({ deadline_date: null }).status).toBe('unknown');
  expect(status({ notice_type: 'General Procurement Notice' }).status).toBe('unknown');
  expect(status({ notice_type: 'Cancellation of Invitation for Bids' }).status).toBe('cancelled');
  expect(status({ notice_type: 'Contract Award' })).toMatchObject({ status: 'closed', deadlineAt: null });
});

test('only fixed publisher addresses are requested, without redirects', async () => {
  let seen = '', redirect: string | undefined;
  await fetchCountryNotices('GN', 2025, async (url, init) => { seen = url; redirect = init.redirect; return answer({ count: 1, data: [row(1)] }); }, noPause);
  expect(seen).toStartWith('https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice?datasetId=DS00979&');
  expect(redirect).toBe('error');
  expect(() => worldBankPageUrl("GN' or 1=1 --", 2025, 0)).toThrow('Invalid collection scope');
});

test('a wrong type, a broken, empty, oversized or incomplete answer fails closed', async () => {
  const collect = (reply: () => Response) => code(fetchCountryNotices('GN', 2025, async () => reply(), noPause));
  expect(await collect(() => answer('<html></html>', 'text/html'))).toBe('unexpected_format');
  for (const body of ['', '   ', '{broken', 'null', '42', '{"notices":{}}']) expect(await collect(() => answer(body))).toBe('unexpected_format');
  expect(await collect(() => answer('a'.repeat(2 * 1024 * 1024 + 1)))).toBe('too_large');
  expect(await collect(() => new Response('x', { status: 503 }))).toBe('unavailable');
  expect(await collect(() => answer({ count: 3, data: [row(1)] }))).toBe('incomplete');
  expect(await code(fetchCountryNotices('GN', 2025, async () => { throw new TypeError('network'); }, noPause))).toBe('unavailable');
});

test('long lists are read page by page', async () => {
  const skips: string[] = [];
  const pages = await fetchCountryNotices('GN', 2025, async url => {
    const skip = Number(new URL(url).searchParams.get('skip'));
    skips.push(String(skip));
    return answer({ count: 1001, data: skip === 0 ? Array.from({ length: 1000 }, (_, index) => row(index + 1)) : [row(1001)] });
  }, noPause);
  expect(skips).toEqual(['0', '1000']);
  expect(pages.flatMap(page => page.rows)).toHaveLength(1001);
});

test('a UTF-8 BOM is preserved, so the digest is the one of the received bytes', async () => {
  const body = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"count":0,"data":[]}')]);
  const [page] = await fetchCountryNotices('GN', 2025, async () => new Response(new Uint8Array(body), { headers: { 'content-type': 'application/json' } }), noPause);
  expect(page.sha256).toBe(createHash('sha256').update(body).digest('hex'));
  expect(createHash('sha256').update(Buffer.from(page.text, 'utf8')).digest('hex')).toBe(page.sha256);
});

test('ranking does not promote a closed award', () => {
  const profile: CompanyProfile = { legalName: 'Fixture SARL', country: 'GN', sectors: ['sanitation'], skills: ['supervision'], operatingCountries: ['GN'], references: [] };
  const { records } = normalizeWorldBankNotices([row(1, { bid_description: 'Sanitation supervision' }), row(2, { notice_type: 'Contract Award' })], 'GN', fetchedAt, 'verified_source');
  const ranked = rankOpportunities(profile, records, new Date(fetchedAt));
  expect(ranked.map(item => [item.externalReference, item.priority === 'REVIEW'])).toEqual([['OP00000001', false], ['OP00000002', true]]);
});
