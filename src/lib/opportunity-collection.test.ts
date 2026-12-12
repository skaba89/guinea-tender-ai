/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectUnit, ingestCountry } from './opportunity-collection';
import { normalizeWorldBankNotices } from './world-bank-notices';

let dir: string, db: PrismaClient;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tender360-collection-'));
  const url = 'file:' + join(dir, 'test.db');
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
}, 60_000);
afterAll(async () => { await db.$disconnect(); await rm(dir, { recursive: true, force: true }); });

const row = (id: number, patch: Record<string, unknown> = {}) => ({ id, bid_description: `Fixture ${id}`, country_code: 'GN', country_name: 'Guinea', deadline_date: '30-Dec-2026', publication_date: '01-Dec-2026', notice_type: 'Invitation for Bids', ...patch });
const base = [row(1), row(2), row(3), row(4), row(5, { deadline_date: '13-Dec-2026' })];
const ingest = (rows: unknown[], fetchedAt: string) => {
  const { records, skipped } = normalizeWorldBankNotices(rows, 'GN', fetchedAt, 'verified_source');
  return db.$transaction(tx => ingestCountry(tx, 'GN', 2025, records, skipped, fetchedAt));
};
const latest = async (reference: string) => JSON.parse((await db.tenderObservationVersion.findFirstOrThrow({ where: { externalReference: reference }, orderBy: { fetchedAt: 'desc' } })).payloadJson);

test('creation, replay, change, expiry, cancellation and withdrawal are told apart', async () => {
  expect(await ingest(base, '2026-12-12T06:00:00Z')).toEqual({ received: 5, created: 5, modified: 0, unchanged: 0, expired: 0, cancelled: 0, withdrawn: 0, skipped: 0 });
  expect(await ingest(base, '2026-12-12T12:00:00Z')).toMatchObject({ created: 0, modified: 0, unchanged: 5 });
  expect(await db.tenderObservationVersion.count()).toBe(5);

  const changed = [row(1), row(2, { deadline_date: '15-Jan-2027' }), row(3, { notice_type: 'Cancelled Invitation for Bids' }), row(5, { deadline_date: '13-Dec-2026' })];
  expect(await ingest(changed, '2026-12-14T06:00:00Z')).toEqual({ received: 4, created: 0, modified: 3, unchanged: 1, expired: 1, cancelled: 1, withdrawn: 1, skipped: 0 });
  expect(await latest('OP00000002')).toMatchObject({ status: 'open', deadlineAt: '2027-01-15T23:59:59Z' });
  expect(await latest('OP00000003')).toMatchObject({ status: 'cancelled' });
  expect(await latest('OP00000004')).toMatchObject({ status: 'unknown', details: { absentFromSource: true } });
  expect(await latest('OP00000005')).toMatchObject({ status: 'closed' });

  // The withdrawn notice comes back: its first version is the current one again.
  await ingest([...changed, row(4)], '2026-12-14T12:00:00Z');
  expect(await latest('OP00000004')).toMatchObject({ status: 'open' });
  expect(await db.tenderObservationVersion.count({ where: { externalReference: 'OP00000004' } })).toBe(2);
});

test('a suspiciously short answer or a demonstration record changes nothing', async () => {
  const before = await db.tenderObservationVersion.count();
  await expect(ingest([row(1)], '2026-12-15T06:00:00Z')).rejects.toThrow('incomplete');
  const { records } = normalizeWorldBankNotices([row(9)], 'GN', '2026-12-15T06:00:00Z', 'demo');
  await expect(db.$transaction(tx => ingestCountry(tx, 'GN', 2025, records, [], '2026-12-15T06:00:00Z'))).rejects.toThrow('Synthetic');
  // An unreadable row could be the missing notice: nothing is withdrawn.
  expect(await ingest([row(1), row(2), row(3), { id: 'broken' }], '2026-12-15T06:00:00Z')).toMatchObject({ withdrawn: 0, skipped: 1 });
  expect(await db.tenderObservationVersion.count()).toBeGreaterThanOrEqual(before);
});

test('a unit retries once, reports its failure and leaves no partial write', async () => {
  let calls = 0;
  const pauses: number[] = [];
  const pause = async (ms: number) => { pauses.push(ms); };
  const now = () => new Date('2026-12-16T06:00:00Z');
  const before = await db.publisherSnapshot.count();
  expect(await collectUnit(db, 'world-bank:SN', { fetcher: async () => { calls += 1; return new Response('', { status: 503 }); }, pause, now })).toEqual({ sourceId: 'world-bank:SN', status: 'failed', attempts: 2, errorCode: 'unavailable' });
  expect([calls, pauses]).toEqual([2, [5000]]);
  expect(await db.publisherSnapshot.count()).toBe(before);
  const ok = async () => new Response(JSON.stringify({ count: 1, data: [row(7, { country_code: 'SN', country_name: 'Senegal' })] }), { headers: { 'content-type': 'application/json' } });
  expect(await collectUnit(db, 'world-bank:SN', { fetcher: ok, pause, now })).toMatchObject({ status: 'collected', attempts: 1, counts: { created: 1 } });
  expect(await db.publisherSnapshot.count()).toBe(before + 1);
});
