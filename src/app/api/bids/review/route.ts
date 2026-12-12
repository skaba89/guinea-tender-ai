import { z } from 'zod';
import { db } from '@/lib/db';
import { reviewActions, reviewBid } from '@/lib/bid-review';
import { writeRoute } from '@/lib/tenant-route';

const id = z.string().trim().min(1).max(200);
const schema = z.object({
  companyId: id,
  draftId: id,
  action: z.enum(reviewActions),
  expectedVersion: z.number().int().min(1),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  comment: z.string().trim().max(4000).optional(),
}).strict().refine(input => input.action !== 'approve' || input.expectedRevision, { message: 'Reviewed revision required' });

export const POST = writeRoute(schema, (input, session) => reviewBid(db, session.userId, input), { maxBytes: 16384 });
