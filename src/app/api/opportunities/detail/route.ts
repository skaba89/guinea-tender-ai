import { z } from 'zod';
import { db } from '@/lib/db';
import { readNotice } from '@/lib/opportunity-catalog';
import { HttpError, readRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const schema = z.object({ companyId: z.string().trim().min(1).max(200), identity: z.string().min(1).max(700) }).strict();

export const GET = readRoute(schema, async ({ companyId, identity }, { userId }) => {
  const { mark, drafts } = await withTenant(db, userId, companyId, 'company:read', async tx => ({
    mark: await tx.opportunityMark.findUnique({ where: { companyId_userId_identity: { companyId, userId, identity } } }),
    drafts: await tx.bidDraft.findMany({ where: { companyId, observation: { identity } }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, title: true, stage: true } }),
  }));
  const notice = await readNotice(db, identity);
  if (!notice) throw new HttpError(404, 'Notice not found');
  return { ...notice, favorite: mark?.favorite ?? false, read: Boolean(mark?.readAt), drafts };
});
