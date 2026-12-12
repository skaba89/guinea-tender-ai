import { z } from 'zod';
import { db } from '@/lib/db';
import { createBidComment, deleteBidComment } from '@/lib/bid-collaboration';
import { writeRoute } from '@/lib/tenant-route';

const id = z.string().trim().min(1).max(200);
const createSchema = z.object({ id: z.uuid(), companyId: id, draftId: id, taskId: id.nullable().optional(), body: z.string().trim().min(1).max(4000) }).strict();

export const POST = writeRoute(createSchema, (input, session) => createBidComment(db, session.userId, input), { maxBytes: 16384, status: 201 });
export const DELETE = writeRoute(z.object({ companyId: id, commentId: id }).strict(), (input, session) => deleteBidComment(db, session.userId, input), { maxBytes: 4096 });
