import type { Prisma, PrismaClient } from '@prisma/client';
import type { UnitResult } from './collection-audit';
import { observationFingerprint, storeTenderObservation } from './observation-repository';
import { persistPublisherSnapshot } from './publisher-snapshot';
import { observationKey, tenderObservationSchema, type TenderObservation } from './tender-observation';
import { fetchCountryNotices, normalizeWorldBankNotices, PublisherError, type Fetcher, type NoticeSkip } from './world-bank-notices';

export type IngestionCounts = {
  received: number; created: number; modified: number; unchanged: number;
  expired: number; cancelled: number; withdrawn: number; skipped: number;
};

type Latest = { fingerprint: string; observation: TenderObservation };

async function latestByIdentity(tx: Prisma.TransactionClient, country: string) {
  const rows = await tx.tenderObservationVersion.findMany({ where: { sourceId: 'world-bank', provenance: 'verified_source', payloadJson: { contains: `"country":"${country}"` } }, orderBy: [{ fetchedAt: 'desc' }, { id: 'desc' }], select: { identity: true, fingerprint: true, payloadJson: true } });
  const latest = new Map<string, Latest>();
  for (const row of rows) {
    if (latest.has(row.identity)) continue;
    latest.set(row.identity, { fingerprint: row.fingerprint, observation: tenderObservationSchema.parse(JSON.parse(row.payloadJson)) });
  }
  for (const [identity, item] of latest) if (item.observation.country !== country) latest.delete(identity);
  return latest;
}

/**
 * Stores a complete list of notices for one country. A change creates a new version; an
 * open notice that the publisher no longer serves becomes "unknown", never "cancelled".
 * Demonstration records are refused.
 */
export async function ingestCountry(tx: Prisma.TransactionClient, country: string, sinceYear: number, records: readonly TenderObservation[], skipped: readonly NoticeSkip[], fetchedAt: string): Promise<IngestionCounts> {
  if (records.some(record => record.provenance !== 'verified_source')) throw new Error('Synthetic notices cannot be stored as opportunities');
  const latest = await latestByIdentity(tx, country);
  const inWindow = [...latest].filter(([, item]) => item.observation.publishedAt !== null && Number(item.observation.publishedAt.slice(0, 4)) >= sinceYear);
  // A truncated answer must not withdraw half of the market.
  if (inWindow.length > 0 && records.length < inWindow.length / 2) throw new PublisherError('incomplete');

  const counts: IngestionCounts = { received: records.length + skipped.length, created: 0, modified: 0, unchanged: 0, expired: 0, cancelled: 0, withdrawn: 0, skipped: skipped.length };
  const served = new Set(skipped.map(item => JSON.stringify(['world-bank', item.id])));
  for (const record of records) {
    const identity = observationKey(record), previous = latest.get(identity);
    served.add(identity);
    if (!previous) counts.created += 1;
    else if (previous.fingerprint === observationFingerprint(record)) counts.unchanged += 1;
    else {
      counts.modified += 1;
      if (previous.observation.status === 'open' && record.status === 'closed') counts.expired += 1;
    }
    if (record.status === 'cancelled' && previous?.observation.status !== 'cancelled') counts.cancelled += 1;
    await storeTenderObservation(tx, record);
  }
  // An unreadable row may be one of the notices that seem to be missing: withdraw nothing then.
  const identified = !skipped.some(item => item.id === 'unknown');
  for (const [identity, { observation }] of identified ? inWindow : []) {
    if (served.has(identity) || observation.status !== 'open') continue;
    await storeTenderObservation(tx, { ...observation, fetchedAt, status: 'unknown', details: { ...observation.details, absentFromSource: true } });
    counts.withdrawn += 1;
  }
  return counts;
}

/** One unit is "world-bank:<country>". Each unit is stored entirely or not at all. */
export async function collectUnit(db: PrismaClient, unit: string, options: { fetcher?: Fetcher; pause?: (ms: number) => Promise<void>; now?: () => Date } = {}): Promise<UnitResult> {
  const pause = options.pause ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const [source, country] = unit.split(':');
  if (source !== 'world-bank' || !country) throw new Error('Unknown collection unit');
  // Last year and this one: older notices can no longer change in a way that matters to a bidder.
  const sinceYear = (options.now?.() ?? new Date()).getUTCFullYear() - 1;

  let errorCode = 'storage';
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const pages = await fetchCountryNotices(country, sinceYear, options.fetcher, () => pause(2_000));
      const fetchedAt = pages[0].fetchedAt;
      const { records, skipped } = normalizeWorldBankNotices(pages.flatMap(page => page.rows), country, fetchedAt, 'verified_source');
      const counts = await db.$transaction(async tx => {
        for (const page of pages) await persistPublisherSnapshot(tx, { sourceId: 'world-bank', sourceUrl: page.sourceUrl, kind: 'json', text: page.text, sha256: page.sha256, fetchedAt: page.fetchedAt });
        return ingestCountry(tx, country, sinceYear, records, skipped, fetchedAt);
      }, { timeout: 120_000, maxWait: 10_000 });
      return { sourceId: unit, status: 'collected', attempts: attempt, sha256: pages[0].sha256, fetchedAt, counts };
    } catch (error) {
      errorCode = error instanceof PublisherError ? error.code : 'storage';
      if (attempt === 1) await pause(5_000);
    }
  }
  return { sourceId: unit, status: 'failed', attempts: 2, errorCode };
}
