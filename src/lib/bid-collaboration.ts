import { Prisma, type PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { readNotice } from './bid-repository';
import { lastReviewRequester, openTaskStatuses, readReviewState } from './bid-review';
import { canAccessCompany } from './company-permissions';
import { HttpError } from './tenant-route';
import { withTenant, type TenantTx } from './tenant-scope';

export const taskStatuses = ['todo', 'in_progress', 'done', 'cancelled'] as const;
export type TaskStatus = typeof taskStatuses[number];

const conflict = (server: unknown) => new HttpError(409, 'Cet élément a été modifié par une autre personne.', { server });

async function findDraft(tx: TenantTx, companyId: string, draftId: string) {
  const draft = await tx.bidDraft.findFirst({ where: { id: draftId, companyId } });
  if (!draft) throw new HttpError(404, 'Candidature introuvable.');
  return draft;
}

/** Work can only be given to a current member who is allowed to do it. */
async function assertCanWork(tx: TenantTx, companyId: string, userId: string | null | undefined) {
  if (!userId) return;
  const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } } });
  if (!canAccessCompany({ userId, companyId, permission: 'bid:write', membership })) {
    throw new HttpError(422, 'La personne choisie ne peut pas travailler sur les candidatures.');
  }
}

export function getBidDetail(db: PrismaClient, userId: string, companyId: string, draftId: string) {
  return withTenant(db, userId, companyId, 'company:read', async tx => {
    const draft = await tx.bidDraft.findFirst({
      where: { id: draftId, companyId },
      include: { observation: true, tasks: { orderBy: { createdAt: 'asc' } }, comments: { orderBy: { createdAt: 'asc' }, take: 500 } },
    });
    if (!draft) throw new HttpError(404, 'Candidature introuvable.');

    const memberships = await tx.companyMembership.findMany({ where: { companyId }, select: { userId: true, companyId: true, role: true } });
    const me = memberships.find(membership => membership.userId === userId)!;
    const may = (permission: Parameters<typeof canAccessCompany>[0]['permission'], membership = me) =>
      canAccessCompany({ userId: membership.userId, companyId, permission, membership });
    const events = may('audit:read')
      ? await tx.auditEvent.findMany({ where: { companyId, entityType: 'bid', entityId: draftId }, orderBy: { createdAt: 'desc' }, take: 200 })
      : null;

    // Former members keep their name on what they wrote.
    const userIds = new Set([
      ...memberships.map(membership => membership.userId), draft.createdBy, draft.responsibleId,
      ...draft.tasks.flatMap(task => [task.createdBy, task.assigneeId]),
      ...draft.comments.map(comment => comment.authorId),
      ...(events ?? []).map(event => event.actorId),
    ].filter((value): value is string => Boolean(value)));
    const users = await tx.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true, name: true, email: true } });

    const latest = await tx.tenderObservationVersion.findFirst({
      where: { identity: draft.observation.identity, provenance: 'verified_source' },
      orderBy: [{ fetchedAt: 'desc' }, { id: 'desc' }],
    });
    const notice = readNotice((latest ?? draft.observation).payloadJson);
    const { observation, tasks, comments, ...fields } = draft;
    const { revision, points } = await readReviewState(tx, companyId, draft);

    return {
      draft: fields,
      revision,
      // Without finance:read, only the fact that an offer is unfinished: a title may hold an amount.
      points: { ...points, draftOffers: may('finance:read') ? points.draftOffers : null, hasDraftOffer: points.draftOffers.length > 0 },
      notice: notice && {
        title: notice.title, issuer: notice.issuer, sourceUrl: notice.sourceUrl, status: notice.status, deadlineAt: notice.deadlineAt,
        changedSinceCreation: latest !== null && latest.id !== observation.id,
      },
      people: users.map(user => ({ id: user.id, name: user.name || user.email })),
      workers: memberships.filter(membership => may('bid:write', membership)).map(membership => membership.userId),
      tasks,
      comments: comments.map(comment => comment.deletedAt ? { ...comment, body: '' } : comment),
      audit: events,
      me: {
        userId, role: me.role, canWrite: may('bid:write'), canModerate: may('members:manage'),
        canDecide: may('bid:approve') && draft.createdBy !== userId,
        canApprove: may('bid:approve') && draft.createdBy !== userId && await lastReviewRequester(tx, companyId, draftId) !== userId,
      },
    };
  });
}

type PlanInput = { companyId: string; draftId: string; expectedVersion: number; title?: string; responsibleId?: string | null; internalDueOn?: string | null };

export function updateBidPlan(db: PrismaClient, userId: string, input: PlanInput) {
  const { companyId, draftId, expectedVersion, ...changes } = input;
  return withTenant(db, userId, companyId, 'bid:write', async tx => {
    const draft = await findDraft(tx, companyId, draftId);
    if (draft.stage !== 'drafting') throw new HttpError(409, 'La candidature n’est plus en rédaction : renvoyez-la en rédaction pour la modifier.');
    if (changes.responsibleId !== draft.responsibleId) await assertCanWork(tx, companyId, changes.responsibleId);
    if (changes.internalDueOn && changes.internalDueOn !== draft.internalDueOn) {
      const observation = await tx.tenderObservationVersion.findUniqueOrThrow({ where: { id: draft.observationId } });
      const deadline = readNotice(observation.payloadJson)?.deadlineAt;
      if (deadline && changes.internalDueOn > new Date(deadline).toISOString().slice(0, 10)) {
        throw new HttpError(422, 'L’échéance interne doit précéder la date limite de l’avis.');
      }
    }

    const updated = await tx.bidDraft.updateMany({
      where: { id: draftId, companyId, stage: 'drafting', version: expectedVersion },
      data: { ...changes, version: { increment: 1 } },
    });
    const current = await findDraft(tx, companyId, draftId);
    if (updated.count !== 1) throw conflict(current);
    await recordAudit(tx, {
      companyId, actorId: userId, entityType: 'bid', entityId: draftId, action: 'bid.plan_updated',
      details: { fields: Object.keys(changes).join(','), version: current.version },
    });
    return current;
  });
}

type NewTask = { id: string; companyId: string; draftId: string; parentId?: string | null; title: string; description?: string; assigneeId?: string | null; dueOn?: string | null };

/**
 * The browser chooses the id, so a request repeated after a lost answer returns the
 * row already created instead of adding a second one.
 */
export function createBidTask(db: PrismaClient, userId: string, input: NewTask) {
  return withTenant(db, userId, input.companyId, 'bid:write', async tx => {
    await findDraft(tx, input.companyId, input.draftId);
    const existing = await tx.bidTask.findFirst({ where: { id: input.id, companyId: input.companyId } });
    if (existing) {
      if (existing.bidDraftId !== input.draftId || existing.createdBy !== userId) throw new HttpError(409, 'Identifiant déjà utilisé.');
      return existing;
    }
    if (input.parentId) {
      const parent = await tx.bidTask.findFirst({ where: { id: input.parentId, companyId: input.companyId, bidDraftId: input.draftId } });
      if (!parent) throw new HttpError(404, 'Tâche introuvable.');
      if (parent.parentId) throw new HttpError(422, 'Une sous-tâche ne peut pas contenir d’autres sous-tâches.');
      if (!openTaskStatuses.includes(parent.status)) throw new HttpError(409, 'La tâche principale est déjà close.');
    }
    await assertCanWork(tx, input.companyId, input.assigneeId);
    const task = await createOnce(() => tx.bidTask.create({ data: {
      id: input.id, companyId: input.companyId, bidDraftId: input.draftId, parentId: input.parentId ?? null, title: input.title,
      description: input.description ?? '', assigneeId: input.assigneeId ?? null, dueOn: input.dueOn ?? null, createdBy: userId,
    } }));
    await recordAudit(tx, { companyId: input.companyId, actorId: userId, entityType: 'bid', entityId: input.draftId, action: 'bid.task_created', details: { taskId: task.id, subTask: Boolean(task.parentId) } });
    return task;
  });
}

type TaskPatch = { companyId: string; taskId: string; expectedVersion: number; title?: string; description?: string; assigneeId?: string | null; dueOn?: string | null; status?: TaskStatus };

export function updateBidTask(db: PrismaClient, userId: string, input: TaskPatch) {
  const { companyId, taskId, expectedVersion, ...changes } = input;
  return withTenant(db, userId, companyId, 'bid:write', async tx => {
    const task = await tx.bidTask.findFirst({ where: { id: taskId, companyId } });
    if (!task) throw new HttpError(404, 'Tâche introuvable.');
    if (changes.assigneeId !== task.assigneeId) await assertCanWork(tx, companyId, changes.assigneeId);
    if (changes.status === 'done') {
      const openChildren = await tx.bidTask.count({ where: { companyId, parentId: taskId, status: { in: openTaskStatuses } } });
      if (openChildren > 0) throw new HttpError(409, `Il reste ${openChildren} sous-tâche(s) ouverte(s).`);
    }
    const updated = await tx.bidTask.updateMany({ where: { id: taskId, companyId, version: expectedVersion }, data: { ...changes, version: { increment: 1 } } });
    const current = await tx.bidTask.findFirstOrThrow({ where: { id: taskId, companyId } });
    if (updated.count !== 1) throw conflict(current);
    // Cancelling a task cancels what depends on it.
    if (changes.status === 'cancelled') {
      await tx.bidTask.updateMany({ where: { companyId, parentId: taskId, status: { in: openTaskStatuses } }, data: { status: 'cancelled', version: { increment: 1 } } });
    }
    await recordAudit(tx, {
      companyId, actorId: userId, entityType: 'bid', entityId: task.bidDraftId, action: 'bid.task_updated',
      details: { taskId, fields: Object.keys(changes).join(','), ...(changes.status ? { from: task.status, to: changes.status } : {}) },
    });
    return current;
  });
}

type NewComment = { id: string; companyId: string; draftId: string; taskId?: string | null; body: string };

export function createBidComment(db: PrismaClient, userId: string, input: NewComment) {
  return withTenant(db, userId, input.companyId, 'bid:write', async tx => {
    await findDraft(tx, input.companyId, input.draftId);
    const existing = await tx.bidComment.findFirst({ where: { id: input.id, companyId: input.companyId } });
    if (existing) {
      if (existing.bidDraftId !== input.draftId || existing.authorId !== userId) throw new HttpError(409, 'Identifiant déjà utilisé.');
      return existing;
    }
    if (input.taskId && !await tx.bidTask.findFirst({ where: { id: input.taskId, companyId: input.companyId, bidDraftId: input.draftId } })) throw new HttpError(404, 'Tâche introuvable.');
    const comment = await createOnce(() => tx.bidComment.create({ data: { id: input.id, companyId: input.companyId, bidDraftId: input.draftId, taskId: input.taskId ?? null, authorId: userId, body: input.body } }));
    await recordAudit(tx, { companyId: input.companyId, actorId: userId, entityType: 'bid', entityId: input.draftId, action: 'bid.comment_added', details: { commentId: comment.id } });
    return comment;
  });
}

/** The author or an owner may withdraw a comment. The row stays, its text is no longer served. */
export function deleteBidComment(db: PrismaClient, userId: string, input: { companyId: string; commentId: string }) {
  return withTenant(db, userId, input.companyId, 'bid:write', async tx => {
    const comment = await tx.bidComment.findFirst({ where: { id: input.commentId, companyId: input.companyId, deletedAt: null } });
    if (!comment) throw new HttpError(404, 'Commentaire introuvable.');
    const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId: input.companyId, userId } } });
    const moderator = canAccessCompany({ userId, companyId: input.companyId, permission: 'members:manage', membership });
    if (comment.authorId !== userId && !moderator) throw new HttpError(403, 'Seul l’auteur ou un propriétaire peut retirer ce commentaire.');
    await tx.bidComment.updateMany({ where: { id: comment.id, companyId: input.companyId }, data: { deletedAt: new Date() } });
    await recordAudit(tx, { companyId: input.companyId, actorId: userId, entityType: 'bid', entityId: comment.bidDraftId, action: 'bid.comment_removed', details: { commentId: comment.id } });
    return { id: comment.id };
  });
}

/** Two identical requests at the same instant: the loser is asked to retry and then reads the winner's row. */
async function createOnce<T>(create: () => Promise<T>) {
  try {
    return await create();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new HttpError(503, 'Enregistrement déjà en cours, réessayez.');
    throw error;
  }
}
