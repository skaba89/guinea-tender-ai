import { z } from 'zod';
import { canAccessCompany } from '@/lib/company-permissions';
import { db } from '@/lib/db';
import { knowledgeFailure } from '@/lib/knowledge-http';
import { createKnowledge, editKnowledge, knowledgeInputSchema, listKnowledge } from '@/lib/knowledge-library';
import { readRoute, writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

export const GET = readRoute(z.object({ companyId: id }).strict(), ({ companyId }, { userId }) =>
  withTenant(db, userId, companyId, 'company:read', async tx => {
    const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } } });
    const may = (permission: 'vault:read' | 'bid:write' | 'bid:approve') => canAccessCompany({ userId, companyId, permission, membership });
    return { ...await listKnowledge(tx, companyId, may('vault:read')), me: { userId, canWrite: may('bid:write'), canApprove: may('bid:approve') } };
  }));

const schema = z.object({ companyId: id, content: knowledgeInputSchema, edit: z.object({ id, updatedAt: z.iso.datetime() }).strict().optional() }).strict();
export const POST = writeRoute(schema, ({ companyId, content, edit }, { userId }) => knowledgeFailure(
  withTenant(db, userId, companyId, 'bid:write', async tx => {
    const actor = { companyId, userId };
    const row = edit ? await editKnowledge(tx, actor, edit.id, edit.updatedAt, content) : await createKnowledge(tx, actor, content);
    return { id: row.id, updatedAt: row.updatedAt.toISOString() };
  })));
