import type { PrismaClient } from '@prisma/client';
import { getBidDetail } from './bid-collaboration';
import { listSections, memoirSections } from './bid-sections';
import { allowedOffline } from './offline-queue';
import { withTenant } from './tenant-scope';

/**
 * Exactly what a device may keep: texts, tasks and comments of one bid. Every field is
 * named here. No e-mail address, administrative file, cost, margin, citation or audit trail.
 */
export async function offlineSnapshot(db: PrismaClient, userId: string, companyId: string, draftId: string) {
  const detail = await getBidDetail(db, userId, companyId, draftId);
  const { sections, companyName, users } = await withTenant(db, userId, companyId, 'company:read', async tx => ({
    sections: await listSections(tx, companyId, draftId),
    companyName: (await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { legalName: true } })).legalName,
    users: await tx.user.findMany({ where: { id: { in: detail.people.map(person => person.id) } }, select: { id: true, name: true } }),
  }));
  // Online, an account without a name is shown by its address: that must not reach the device.
  const names = new Map(users.map(user => [user.id, user.name?.trim() || 'Membre sans nom']));
  // A standard section nobody has started yet can be started offline: version 0.
  const missing = memoirSections.filter(standard => !sections.some(section => section.sectionKey === standard.key));
  return {
    userId, companyId, draftId, companyName, savedAt: new Date().toISOString(),
    draft: { title: detail.draft.title, stage: detail.draft.stage, version: detail.draft.version, canWrite: detail.me.canWrite },
    sections: [
      ...sections.filter(section => allowedOffline(section.sectionKey)).map(({ sectionKey, title, body, version }) => ({ sectionKey, title, body, version })),
      ...missing.map(({ key, title }) => ({ sectionKey: key, title, body: '', version: 0 })),
    ],
    tasks: detail.tasks.map(({ id, parentId, title, description, status, dueOn, assigneeId, version }) => ({ id, parentId, title, description, status, dueOn, assigneeId, version })),
    comments: detail.comments.filter(comment => !comment.deletedAt).map(comment => ({ id: comment.id, author: names.get(comment.authorId) ?? '', body: comment.body, taskId: comment.taskId, createdAt: comment.createdAt })),
    people: detail.workers.map(id => ({ id, name: names.get(id) ?? '' })),
  };
}
