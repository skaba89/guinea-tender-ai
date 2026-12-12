/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GET as detail } from '../app/api/opportunities/detail/route';
import { POST as marks } from '../app/api/opportunities/marks/route';
import { GET as list } from '../app/api/opportunities/route';
import { storeTenderObservation } from './observation-repository';
import { latestNotices, noticeFilterSchema, readNotice, searchNotices } from './opportunity-catalog';

let dir: string, db: PrismaClient, companyId: string;
const now = new Date('2026-12-12T10:00:00Z');
const notice = (reference: string, patch: Record<string, unknown> = {}) => ({
  sourceId: 'world-bank', externalReference: reference, title: `Réseau ${reference}`, issuer: 'Projet P1', sourceUrl: 'https://example.invalid/a', country: 'GN',
  fetchedAt: '2026-12-12T06:00:00Z', publishedAt: '2026-12-01T00:00:00Z', deadlineAt: '2026-12-30T23:59:59Z', status: 'open', provenance: 'verified_source', details: { noticeType: 'Invitation for Bids' }, ...patch,
});
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tender360-catalog-'));
  const url = 'file:' + join(dir, 'test.db');
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
  const profile = { legalName: 'A', country: 'GN', sectors: ['réseau'], skills: [], operatingCountries: ['GN'], references: [] };
  companyId = (await db.company.create({ data: { legalName: 'A', country: 'GN', profileJson: JSON.stringify(profile) } })).id;
  await storeTenderObservation(db, notice('A'));
  await storeTenderObservation(db, notice('A', { deadlineAt: '2027-01-10T23:59:59Z', fetchedAt: '2026-12-12T08:00:00Z' }));
  await storeTenderObservation(db, notice('B', { deadlineAt: '2026-12-12T09:00:00Z' }));
  await storeTenderObservation(db, notice('C', { status: 'cancelled' }));
  await storeTenderObservation(db, notice('D', { provenance: 'demo' }));
  await storeTenderObservation(db, notice('E', { title: 'Reseau A', deadlineAt: '2026-12-15T23:59:59Z' }));
}, 60_000);
afterAll(async () => { await db.$disconnect(); await rm(dir, { recursive: true, force: true }); });

const search = async (filter: Record<string, unknown>, userId = 'alice') => {
  const notices = await latestNotices(db);
  const result = await db.$transaction(tx => searchNotices(tx, notices, { companyId, userId }, noticeFilterSchema.parse(filter), now));
  return result.items.map(item => item.externalReference);
};

test('filters use the current version and the current time, and demo data stays out', async () => {
  expect(await search({})).toEqual(['E', 'A']);
  expect(await search({ status: 'closed' })).toEqual(['B']);
  expect(await search({ status: 'cancelled' })).toEqual(['C']);
  expect((await search({ status: 'all' })).sort()).toEqual(['A', 'B', 'C', 'E']);
  expect(await search({ withinDays: 7, status: 'all' })).toEqual(['E']);
  expect(await search({ query: 'RÉSEAU e' })).toEqual(['E', 'A']);
  expect(await search({ noticeType: 'Contract Award', status: 'all' })).toEqual([]);
});

test('the home country comes first by default, and the copy in memory follows a new collection', async () => {
  await storeTenderObservation(db, notice('S', { country: 'SN', deadlineAt: '2026-12-13T23:59:59Z' }));
  expect(await search({})).toEqual(['E', 'A', 'S']);
  expect(await search({ sort: 'deadline' })).toEqual(['S', 'E', 'A']);
  const before = await latestNotices(db);
  expect(await latestNotices(db)).toBe(before);
  await storeTenderObservation(db, notice('S', { country: 'SN', status: 'cancelled', fetchedAt: '2026-12-12T09:00:00Z' }));
  expect(await search({ country: 'SN', status: 'all' })).toEqual(['S']);
  expect(await search({ country: 'SN' })).toEqual([]);
});

test('a catalogue over its limit is shortened and says so instead of failing', async () => {
  const small = await latestNotices(db, 2);
  expect(small.truncated).toBe(true);
  expect(small.notices.map(item => item.observation.externalReference)).toEqual(['S', 'A']);
  expect((await latestNotices(db)).truncated).toBe(false);
});

test('marks belong to one user', async () => {
  const identity = JSON.stringify(['world-bank', 'A']);
  await db.opportunityMark.create({ data: { companyId, userId: 'alice', identity, favorite: true, readAt: now } });
  expect(await search({ mark: 'favorite' })).toEqual(['A']);
  expect(await search({ mark: 'unread' })).toEqual(['E']);
  expect(await search({ mark: 'favorite' }, 'bob')).toEqual([]);
});

test('the history shows what changed, and same-title notices are signalled without being merged', async () => {
  const found = await readNotice(db, JSON.stringify(['world-bank', 'A']), now);
  expect(found?.versions.map(version => [version.current, version.changes])).toEqual([
    [true, [{ field: 'deadlineAt', before: '2026-12-30T23:59:59Z', after: '2027-01-10T23:59:59Z' }]], [false, []],
  ]);
  expect(found?.similar.map(item => item.externalReference)).toEqual(['E']);
  expect(await readNotice(db, JSON.stringify(['world-bank', 'D']), now)).toBeNull();
});

test('routes refuse a missing session and a foreign origin before any read', async () => {
  const previous = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = 'https://app.invalid';
  try {
    expect((await list(new NextRequest('https://app.invalid/api/opportunities?companyId=a'))).status).toBe(401);
    expect((await detail(new NextRequest('https://app.invalid/api/opportunities/detail?companyId=a&identity=b'))).status).toBe(401);
    const post = (origin: string) => marks(new NextRequest('https://app.invalid/api/opportunities/marks', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' }));
    expect((await post('https://other.invalid')).status).toBe(403);
    expect((await post('https://app.invalid')).status).toBe(401);
  } finally { if (previous === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previous; }
});
