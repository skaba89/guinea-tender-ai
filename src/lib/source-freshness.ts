import type { PrismaClient } from '@prisma/client';
import { publisherSources } from './source-registry';

export function evaluateFreshness(lastSeen: Date | null, now: Date, maxAgeHours = 24) {
  if (!Number.isFinite(now.getTime()) || !Number.isFinite(maxAgeHours) || maxAgeHours <= 0 || maxAgeHours > 168) throw Error('Invalid freshness policy');
  if (!lastSeen) return { status: 'missing' as const, ageHours: null };
  const age = (now.getTime() - lastSeen.getTime()) / 3600000;
  if (!Number.isFinite(age) || age < 0) return { status: 'invalid' as const, ageHours: null };
  return { status: age > maxAgeHours ? 'stale' as const : 'fresh' as const, ageHours: Math.round(age * 100) / 100 };
}

/** Last complete collection per source. A fresh source says nothing about the validity of a notice. */
export async function summarizePublisherFreshness(db: PrismaClient, now = new Date(), maxAgeHours = 24) {
  const lastRun = await db.collectionRun.findFirst({ where: { status: { not: 'running' } }, orderBy: [{ startedAt: 'desc' }, { id: 'desc' }], select: { status: true, finishedAt: true } });
  const sources = await Promise.all(Object.entries(publisherSources).map(async ([sourceId, source]) => {
    const row = source.authorized ? await db.publisherSnapshot.findFirst({ where: { sourceId }, orderBy: { lastSeenAt: 'desc' }, select: { lastSeenAt: true } }) : null;
    return {
      sourceId, name: source.name, homepage: source.homepage, note: source.note, authorized: source.authorized,
      lastSeenAt: row?.lastSeenAt.toISOString() ?? null, ...evaluateFreshness(row?.lastSeenAt ?? null, now, maxAgeHours),
    };
  }));
  return { sources, lastRun: lastRun ? { status: lastRun.status, finishedAt: lastRun.finishedAt?.toISOString() ?? null } : null };
}
