import { z } from 'zod';
import { db } from '@/lib/db';
import { createBidTask, taskStatuses, updateBidTask } from '@/lib/bid-collaboration';
import { writeRoute } from '@/lib/tenant-route';

const id = z.string().trim().min(1).max(200);
const title = z.string().trim().min(1).max(300);
const description = z.string().trim().max(4000);
const createSchema = z.object({
  id: z.uuid(), companyId: id, draftId: id, parentId: id.nullable().optional(), title,
  description: description.optional(), assigneeId: id.nullable().optional(), dueOn: z.iso.date().nullable().optional(),
}).strict();
const updateSchema = z.object({
  companyId: id, taskId: id, expectedVersion: z.number().int().min(1), title: title.optional(), description: description.optional(),
  assigneeId: id.nullable().optional(), dueOn: z.iso.date().nullable().optional(), status: z.enum(taskStatuses).optional(),
}).strict();

export const POST = writeRoute(createSchema, (input, session) => createBidTask(db, session.userId, input), { maxBytes: 16384, status: 201 });
export const PATCH = writeRoute(updateSchema, (input, session) => updateBidTask(db, session.userId, input), { maxBytes: 16384 });
