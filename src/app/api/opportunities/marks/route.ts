import { z } from 'zod';
import { db } from '@/lib/db';
import { HttpError, writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const schema = z.object({
  companyId: z.string().trim().min(1).max(200), identity: z.string().min(1).max(700),
  favorite: z.boolean().optional(), read: z.boolean().optional(),
}).strict().refine(value => value.favorite !== undefined || value.read !== undefined);

// Personal to the user: a favourite or a read notice is never shown to colleagues.
export const POST = writeRoute(schema, async ({ companyId, identity, favorite, read }, { userId }) => {
  return withTenant(db, userId, companyId, 'company:read', async tx => {
    const notice = await tx.tenderObservationVersion.findFirst({ where: { identity, provenance: 'verified_source' }, select: { id: true } });
    if (!notice) throw new HttpError(404, 'Notice not found');
    const change = { ...(favorite === undefined ? {} : { favorite }), ...(read === undefined ? {} : { readAt: read ? new Date() : null }) };
    const mark = await tx.opportunityMark.upsert({ where: { companyId_userId_identity: { companyId, userId, identity } }, create: { companyId, userId, identity, ...change }, update: change });
    return { favorite: mark.favorite, read: Boolean(mark.readAt) };
  });
});
