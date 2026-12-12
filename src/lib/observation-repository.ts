import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { observationKey, tenderObservationSchema } from './tender-observation';

/** Digest of the notice without its collection time: same facts, same fingerprint. */
export function observationFingerprint(input: unknown) {
  const { fetchedAt, ...stable } = tenderObservationSchema.parse(input);
  return createHash('sha256').update(JSON.stringify(stable)).digest('hex');
}

// Trusted ingestion worker only; provenance is supplied by verified source configuration.
export async function storeTenderObservation(db: PrismaClient | Prisma.TransactionClient, input: unknown) {
  const record = tenderObservationSchema.parse(input);
  const fingerprint = observationFingerprint(record), identity = observationKey(record);
  const fetchedAt = new Date(record.fetchedAt), payloadJson = JSON.stringify(record);
  const version = await db.tenderObservationVersion.upsert({
    where: { identity_fingerprint: { identity, fingerprint } },
    create: { identity, fingerprint, sourceId: record.sourceId, externalReference: record.externalReference, provenance: record.provenance, payloadJson, fetchedAt },
    update: {},
  });
  await db.tenderObservationVersion.updateMany({ where: { id: version.id, fetchedAt: { lt: fetchedAt } }, data: { fetchedAt, payloadJson } });
  return db.tenderObservationVersion.findUniqueOrThrow({ where: { id: version.id } });
}
