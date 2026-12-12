import { z } from 'zod';
import { db } from '@/lib/db';
import { knowledgeFailure } from '@/lib/knowledge-http';
import { approveKnowledge, withdrawKnowledge } from '@/lib/knowledge-library';
import { writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);
const schema = z.object({ companyId: id, id, updatedAt: z.iso.datetime(), approved: z.boolean(), acceptWithoutEvidence: z.boolean().default(false) }).strict();

export const POST = writeRoute(schema, (input, { userId }) => knowledgeFailure(
  withTenant(db, userId, input.companyId, 'bid:approve', async tx => {
    const actor = { companyId: input.companyId, userId };
    const row = input.approved ? await approveKnowledge(tx, actor, input.id, input.updatedAt, input.acceptWithoutEvidence) : await withdrawKnowledge(tx, actor, input.id, input.updatedAt);
    return { id: row.id, approved: row.approved, updatedAt: row.updatedAt.toISOString() };
  })));
