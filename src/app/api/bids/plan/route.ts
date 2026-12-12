import { z } from 'zod';
import { db } from '@/lib/db';
import { updateBidPlan } from '@/lib/bid-collaboration';
import { writeRoute } from '@/lib/tenant-route';

const id = z.string().trim().min(1).max(200);
const schema = z.object({
  companyId: id,
  draftId: id,
  expectedVersion: z.number().int().min(1),
  title: z.string().trim().min(1).max(500).optional(),
  responsibleId: id.nullable().optional(),
  internalDueOn: z.iso.date().nullable().optional(),
}).strict();

export const POST = writeRoute(schema, (input, session) => updateBidPlan(db, session.userId, input), { maxBytes: 8192 });
