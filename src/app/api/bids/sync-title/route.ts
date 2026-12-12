import { z } from 'zod';
import { recordAudit } from '@/lib/audit-log';
import { db } from '@/lib/db';
import { HttpError, writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

const id = z.string().trim().min(1).max(200);
const schema = z.object({ companyId: id, draftId: id, title: z.string().trim().min(1).max(500), baseUpdatedAt: z.iso.datetime({ offset: true }) }).strict();

// Used by the workspace summary, which knows the last update date of a draft and
// not its version. The detail page goes through /api/bids/plan.
export const POST = writeRoute(schema, (input, session) => {
  const base = new Date(input.baseUpdatedAt);
  if (base.getTime() > Date.now()) throw new HttpError(400, 'Invalid version');
  const next = new Date(Math.max(Date.now(), base.getTime() + 1));
  return withTenant(db, session.userId, input.companyId, 'bid:write', async tx => {
    const changed = await tx.bidDraft.updateMany({
      where: { id: input.draftId, companyId: input.companyId, stage: 'drafting', updatedAt: base },
      data: { title: input.title, updatedAt: next, version: { increment: 1 } },
    });
    if (changed.count !== 1) throw new HttpError(409, 'Conflict or draft unavailable', { requiresConflictReview: true });
    await recordAudit(tx, { companyId: input.companyId, actorId: session.userId, entityType: 'bid', entityId: input.draftId, action: 'bid.plan_updated', details: { fields: 'title' } });
    return { updatedAt: next.toISOString(), requiresConflictReview: false };
  });
}, { maxBytes: 8192 });
