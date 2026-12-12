import type { Prisma } from '@prisma/client';
import { z } from 'zod';

const id = z.string().trim().min(1).max(200);
const name = z.string().regex(/^[a-z][a-z0-9_.]{1,79}$/);
const value = z.union([z.string().max(500), z.number(), z.boolean(), z.null()]);
const schema = z.object({
  companyId: id, actorId: id, entityType: name, entityId: id, action: name,
  details: z.record(z.string().max(80), value).default({}),
}).strict();

/**
 * Must be called with the transaction that performs the change, so the change and
 * its trace commit or roll back together. Never put secrets, file content, payment
 * credentials or message destinations in details.
 */
export function recordAudit(tx: Prisma.TransactionClient, input: z.input<typeof schema>) {
  const { details, ...event } = schema.parse(input);
  return tx.auditEvent.create({ data: { ...event, detailsJson: JSON.stringify(details) } });
}
