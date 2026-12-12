import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { validateCollectionResults } from './collection-result-contract';

// Trusted worker only. One collection at a time: the lease is renewed before each unit and
// expires by itself if the process dies. Results are saved after each unit, so a run that
// stops halfway keeps what it did and can be resumed.

const LEASE_MS = 10 * 60_000;
export type UnitResult = {
  sourceId: string; status: 'collected' | 'failed'; attempts: number; sha256?: string; fetchedAt?: string; errorCode?: string;
  counts?: Record<string, number>;
};

export async function runAuditedCollection(db: PrismaClient, units: readonly string[], collect: (unit: string) => Promise<UnitResult>) {
  if (process.env.ENABLE_PUBLISHER_COLLECTION !== 'true') throw new Error('Collection disabled');
  if (units.length === 0 || units.length > 20 || new Set(units).size !== units.length) throw new Error('Invalid collection scope');
  const owner = randomUUID(), now = new Date();
  await db.collectionLease.upsert({ where: { id: 'publisher' }, create: { id: 'publisher', owner: '', expiresAt: new Date(0) }, update: {} });
  const acquired = await db.collectionLease.updateMany({ where: { id: 'publisher', expiresAt: { lte: now } }, data: { owner, expiresAt: new Date(now.getTime() + LEASE_MS) } });
  if (acquired.count !== 1) return { status: 'busy' as const };

  let runId: string | undefined;
  try {
    // Holding the lease proves that no other run is alive.
    await db.collectionRun.updateMany({ where: { status: 'running' }, data: { status: 'interrupted', finishedAt: now } });
    runId = (await db.collectionRun.create({ data: { status: 'running', sourcesJson: JSON.stringify(units) } })).id;
    const results: UnitResult[] = [];
    for (const unit of units) {
      const renewed = await db.collectionLease.updateMany({ where: { id: 'publisher', owner, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date(Date.now() + LEASE_MS) } });
      if (renewed.count !== 1) throw new Error('Collection lease lost');
      results.push(await collect(unit));
      await db.collectionRun.update({ where: { id: runId }, data: { resultsJson: JSON.stringify(results) } });
    }
    validateCollectionResults(units, results);
    const collected = results.filter(result => result.status === 'collected').length;
    const status = collected === units.length ? 'collected' as const : collected > 0 ? 'partial' as const : 'failed' as const;
    await db.collectionRun.update({ where: { id: runId }, data: { status, finishedAt: new Date() } });
    return { status, runId, results };
  } catch (error) {
    // Only a run still marked as ours: another process may have taken over after a lost lease.
    if (runId) await db.collectionRun.updateMany({ where: { id: runId, status: 'running' }, data: { status: 'failed', finishedAt: new Date() } });
    throw error;
  } finally {
    await db.collectionLease.updateMany({ where: { id: 'publisher', owner }, data: { expiresAt: new Date(0) } });
  }
}

/** Units of the latest run that were not collected, or none if it was complete. */
export async function unitsToResume(db: PrismaClient) {
  const run = await db.collectionRun.findFirst({ where: { status: { not: 'running' } }, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }] });
  if (!run || run.status === 'collected') return [];
  const done = (JSON.parse(run.resultsJson ?? '[]') as UnitResult[]).filter(result => result.status === 'collected').map(result => result.sourceId);
  return (JSON.parse(run.sourcesJson) as string[]).filter(unit => !done.includes(unit));
}
