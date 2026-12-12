import { openTaskStatuses } from './bid-review';
import type { PrismaClient } from '@prisma/client';
import { canAccessCompany } from './company-permissions';
import { tenderObservationSchema } from './tender-observation';
import { withTenant } from './tenant-scope';

const DAY = 86400000;
const day = (date: Date) => date.toISOString().slice(0, 10);

/** What needs attention in one company, counted on its whole data. Conakry is UTC. */
export function getCompanyCockpit(db: PrismaClient, userId: string, companyId: string, now = new Date()) {
  const today = day(now), inSevenDays = day(new Date(now.getTime() + 7 * DAY)), inThirtyDays = day(new Date(now.getTime() + 30 * DAY));
  return withTenant(db, userId, companyId, 'company:read', async tx => {
    const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } }, select: { userId: true, companyId: true, role: true } });
    const may = (permission: 'bid:approve' | 'vault:read') => canAccessCompany({ userId, companyId, permission, membership });

    const stages = await tx.bidDraft.groupBy({ by: ['stage'], where: { companyId }, _count: { _all: true } });
    const inPreparation = await tx.bidDraft.findMany({
      where: { companyId, stage: { notIn: ['archived'] } }, orderBy: { updatedAt: 'desc' }, take: 200,
      select: { id: true, title: true, stage: true, internalDueOn: true, observation: { select: { payloadJson: true } } },
    });
    const deadlines = inPreparation.flatMap(draft => {
      const notice = tenderObservationSchema.safeParse(JSON.parse(draft.observation.payloadJson));
      const noticeDeadline = notice.success && notice.data.deadlineAt ? notice.data.deadlineAt : null;
      const dates = [draft.internalDueOn && `${draft.internalDueOn}T23:59:59.000Z`, noticeDeadline].filter((value): value is string => !!value);
      if (!dates.length) return [];
      const dueAt = dates.sort((a, b) => Date.parse(a) - Date.parse(b))[0];
      return [{ draftId: draft.id, title: draft.title, stage: draft.stage, dueAt, internal: dueAt !== noticeDeadline, overdue: Date.parse(dueAt) < now.getTime() }];
    }).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));

    const openTasks = { companyId, status: { in: openTaskStatuses } };
    const documents = { companyId, archivedAt: null };
    return {
      generatedAt: now.toISOString(),
      stages: Object.fromEntries(stages.map(row => [row.stage, row._count._all])),
      // The author of a draft cannot approve it, so their own drafts are not counted.
      awaitingMyApproval: may('bid:approve') ? await tx.bidDraft.count({ where: { companyId, stage: 'in_review', createdBy: { not: userId } } }) : null,
      deadlines: deadlines.slice(0, 5),
      tasks: {
        overdue: await tx.bidTask.count({ where: { ...openTasks, dueOn: { lt: today } } }),
        dueSoon: await tx.bidTask.count({ where: { ...openTasks, dueOn: { gte: today, lte: inSevenDays } } }),
        mine: await tx.bidTask.count({ where: { ...openTasks, assigneeId: userId } }),
      },
      documents: may('vault:read') ? {
        total: await tx.vaultDocument.count({ where: documents }),
        expired: await tx.vaultDocument.count({ where: { ...documents, expiresOn: { lt: today } } }),
        expiring: await tx.vaultDocument.count({ where: { ...documents, expiresOn: { gte: today, lte: inThirtyDays } } }),
      } : null,
    };
  });
}
export type CompanyCockpit = Awaited<ReturnType<typeof getCompanyCockpit>>;
