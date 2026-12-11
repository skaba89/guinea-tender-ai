import type { PrismaClient } from '@prisma/client';
import { storeTenderObservation } from './observation-repository';
import { collectWorldBankGuinea, type NoticeSkip } from './world-bank-notices';
import type { TenderObservation } from './tender-observation';

// Trusted collector entrypoint. Demo rows are refused so they cannot reach the radar.
export async function persistVerifiedNotices(db: PrismaClient, records: readonly TenderObservation[]) {
  if (records.some(record => record.provenance !== 'verified_source')) throw new Error('Synthetic notices cannot be stored as opportunities');
  let stored = 0;
  for (const record of records) {
    await storeTenderObservation(db, record);
    stored += 1;
  }
  return { stored };
}

export async function collectAndPersistWorldBankGuinea(db: PrismaClient, fetcher?: (url: string, init: RequestInit) => Promise<Response>) {
  const collected = await collectWorldBankGuinea(fetcher);
  if (collected.synthetic || collected.records.some(record => record.provenance !== 'verified_source')) {
    throw new Error('Live collection did not attest provenance');
  }
  const persisted = await persistVerifiedNotices(db, collected.records);
  return { ...collected, ...persisted, skipped: collected.skipped satisfies NoticeSkip[] };
}
