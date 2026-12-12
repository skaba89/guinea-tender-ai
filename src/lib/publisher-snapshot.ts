import type { Prisma } from '@prisma/client';
import { reviewPublisherSnapshot } from './source-review';

// The raw response is kept as evidence, once per content. Seeing the same bytes again
// only moves lastSeenAt forward.
export async function persistPublisherSnapshot(tx: Prisma.TransactionClient, snapshot: Parameters<typeof reviewPublisherSnapshot>[0]) {
  reviewPublisherSnapshot(snapshot);
  const seenAt = new Date(snapshot.fetchedAt);
  const key = { sourceId: snapshot.sourceId, sha256: snapshot.sha256 };
  const row = await tx.publisherSnapshot.upsert({
    where: { sourceId_sha256: key },
    create: { ...key, sourceUrl: snapshot.sourceUrl, kind: snapshot.kind, body: snapshot.text, lastSeenAt: seenAt },
    update: {},
  });
  await tx.publisherSnapshot.updateMany({ where: { id: row.id, lastSeenAt: { lt: seenAt } }, data: { lastSeenAt: seenAt } });
  return row.id;
}
