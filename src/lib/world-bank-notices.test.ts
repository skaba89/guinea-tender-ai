/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { collectWorldBankGuinea, normalizeWorldBankNotices, sha256Text } from './world-bank-notices';
import { persistVerifiedNotices } from './world-bank-ingestion';
import { rankOpportunities } from './opportunity-ranking';
import type { CompanyProfile } from './company-profile';
import type { TenderObservation } from './tender-observation';
import type { PrismaClient } from '@prisma/client';

const fetchedAt = '2026-12-11T22:00:00.000Z';
const payload = {
  procnotices: [
    {
      id: 'OP-AWARD-1',
      notice_type: 'Contract Award',
      noticedate: '10-Dec-2026',
      notice_status: 'Published',
      project_ctry_name: 'Guinea',
      project_name: 'Fixture water project',
      bid_reference_no: 'FIX-1',
      bid_description: 'Fixture award, not a live tender',
      submission_date: '2026-12-10T00:00:00Z',
    },
    {
      id: 'OP-EOI-1',
      notice_type: 'Request for Expression of Interest',
      noticedate: '01-Dec-2026',
      notice_status: 'Published',
      project_ctry_name: 'Guinea',
      project_name: 'Fixture sanitation supervision',
      bid_reference_no: 'FIX-2',
      bid_description: 'Fixture expression of interest',
      submission_date: '2026-12-30T00:00:00Z',
    },
    {
      id: 'OP-PNG-1',
      notice_type: 'Request for Bids',
      noticedate: '01-Dec-2026',
      notice_status: 'Published',
      project_ctry_name: 'Papua New Guinea',
      project_name: 'Must not be coded as Guinea',
      bid_description: 'Fixture',
      submission_date: '2026-12-30T00:00:00Z',
    },
    {
      id: 'OP-BISS-1',
      notice_type: 'Contract Award',
      noticedate: '01-Dec-2026',
      notice_status: 'Published',
      project_ctry_name: 'Guinea-Bissau',
      project_name: 'Bissau fixture',
      bid_description: 'Fixture',
      submission_date: '2026-12-01T00:00:00Z',
    },
    {
      id: 'OP-REGION-1',
      notice_type: 'Contract Award',
      noticedate: '01-Dec-2026',
      notice_status: 'Published',
      project_ctry_name: 'Western and Central Africa',
      project_name: 'Regional fixture',
      bid_description: 'Fixture',
      submission_date: '2026-12-01T00:00:00Z',
    },
    {
      id: 'OP-EOI-1',
      notice_type: 'Request for Expression of Interest',
      noticedate: '01-Dec-2026',
      notice_status: 'Published',
      project_ctry_name: 'Guinea',
      project_name: 'Duplicate fixture',
      bid_description: 'Fixture',
      submission_date: '2026-12-30T00:00:00Z',
    },
    {
      id: 'OP-CANCEL-1',
      notice_type: 'Request for Bids',
      noticedate: '01-Nov-2026',
      notice_status: 'Cancelled',
      project_ctry_name: 'Guinea',
      project_name: 'Cancelled fixture',
      bid_description: 'Fixture',
      submission_date: '2026-12-30T00:00:00Z',
    },
  ],
};

const raw = JSON.stringify(payload);
const digest = sha256Text(raw);
const profile: CompanyProfile = {
  legalName: 'Fixture SARL',
  country: 'GN',
  sectors: ['sanitation'],
  skills: ['sanitation', 'supervision'],
  operatingCountries: ['GN'],
  references: [],
};

test('fixture payload stays demo and does not invent a Guinea code for other countries', () => {
  const result = normalizeWorldBankNotices(raw, fetchedAt, 'demo', digest);
  expect(result.synthetic).toBe(true);
  expect(result.records.map(record => [record.externalReference, record.country])).toEqual([
    ['OP-AWARD-1', 'GN'],
    ['OP-EOI-1', 'GN'],
    ['OP-PNG-1', 'PG'],
    ['OP-BISS-1', 'GW'],
    ['OP-CANCEL-1', 'GN'],
  ]);
  const award = result.records[0];
  expect(award.provenance).toBe('demo');
  expect(award.status).toBe('closed');
  expect(award.country).toBe('GN');
  expect(award.title).toContain('Fixture water project');
  expect(award.sourceUrl).toBe('https://projects.worldbank.org/en/projects-operations/procurement-detail/OP-AWARD-1');
  expect(result.records.find(record => record.externalReference === 'OP-EOI-1')?.status).toBe('open');
  expect(result.records.find(record => record.externalReference === 'OP-BISS-1')?.country).toBe('GW');
  expect(result.records.find(record => record.externalReference === 'OP-CANCEL-1')?.status).toBe('cancelled');
  expect(result.skipped.map(skip => skip.reason).sort()).toEqual(['duplicate', 'unknown_country']);
});

test('a non-JSON publisher response is rejected before parsing', async () => {
  const fetcher = async () => new Response('<html>not a notice</html>', { status: 200, headers: { 'content-type': 'text/html' } });
  await expect(collectWorldBankGuinea(fetcher)).rejects.toThrow('Unexpected World Bank format');
});

test('fingerprint mismatch and malformed JSON fail closed', () => {
  expect(() => normalizeWorldBankNotices(raw, fetchedAt, 'demo', 'ab'.repeat(32))).toThrow('fingerprint');
  expect(() => normalizeWorldBankNotices('{', fetchedAt, 'demo', sha256Text('{'))).toThrow('Malformed');
});

test('synthetic notices are refused before persistence, and ranking does not promote a closed award', async () => {
  const result = normalizeWorldBankNotices(raw, fetchedAt, 'demo', digest);
  await expect(persistVerifiedNotices({} as PrismaClient, result.records)).rejects.toThrow('Synthetic');
  const open: TenderObservation = {
    ...result.records.find(record => record.externalReference === 'OP-EOI-1')!,
    provenance: 'verified_source',
  };
  const closed: TenderObservation = {
    ...result.records.find(record => record.externalReference === 'OP-AWARD-1')!,
    provenance: 'verified_source',
  };
  const ranked = rankOpportunities(profile, [open, closed], new Date(fetchedAt));
  expect(ranked.find(item => item.externalReference === 'OP-AWARD-1')?.priority).toBe('REVIEW');
  expect(ranked.find(item => item.externalReference === 'OP-EOI-1')?.priority).not.toBe('REVIEW');
});
