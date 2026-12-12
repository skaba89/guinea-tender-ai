import { z } from 'zod';
import { db } from '@/lib/db';
import { knowledgeFailure } from '@/lib/knowledge-http';
import { deleteKnowledge } from '@/lib/knowledge-library';
import { writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

export const POST = writeRoute(z.object({ companyId: id, id, updatedAt: z.iso.datetime() }).strict(), (input, { userId }) => knowledgeFailure(
  withTenant(db, userId, input.companyId, 'bid:write', async tx => {
    await deleteKnowledge(tx, { companyId: input.companyId, userId }, input.id, input.updatedAt);
    return { deleted: true };
  })));
