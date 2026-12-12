import { z } from 'zod';
import { getBidDetail } from '@/lib/bid-collaboration';
import { listSections, memoirSections } from '@/lib/bid-sections';
import { db } from '@/lib/db';
import { readRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';

const id = z.string().trim().min(1).max(200);

// Exactly what a device may keep: texts, tasks and comments of one dossier. No
// e-mail address, administrative file, financial figure, citation or audit trail.
export const GET = readRoute(z.object({ companyId: id, draftId: id }).strict(), async ({ companyId, draftId }, { userId }) => {
  const detail = await getBidDetail(db, userId, companyId, draftId);
  const { sections, companyName } = await withTenant(db, userId, companyId, 'company:read', async tx => ({
    sections: await listSections(tx, companyId, draftId),
    companyName: (await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { legalName: true } })).legalName,
  }));
  const names = new Map(detail.people.map(person => [person.id, person.name]));
  // A standard section nobody has started yet can be started offline: version 0.
  const missing = memoirSections.filter(standard => !sections.some(section => section.sectionKey === standard.key));
  return {
    userId, companyId, draftId, companyName, savedAt: new Date().toISOString(),
    draft: { title: detail.draft.title, stage: detail.draft.stage, version: detail.draft.version, canWrite: detail.me.canWrite },
    sections: [
      ...sections.map(({ sectionKey, title, body, version }) => ({ sectionKey, title, body, version })),
      ...missing.map(({ key, title }) => ({ sectionKey: key, title, body: '', version: 0 })),
    ],
    tasks: detail.tasks.map(({ id: taskId, parentId, title, description, status, dueOn, assigneeId, version }) => ({ id: taskId, parentId, title, description, status, dueOn, assigneeId, version })),
    comments: detail.comments.filter(comment => !comment.deletedAt).map(comment => ({ id: comment.id, author: names.get(comment.authorId) ?? '', body: comment.body, taskId: comment.taskId, createdAt: comment.createdAt })),
    people: detail.people.filter(person => detail.workers.includes(person.id)),
  };
});
