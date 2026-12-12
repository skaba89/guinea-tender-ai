import { createHash } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { memoirSections } from './bid-sections';
import type { CompanyPermission } from './company-permissions';
import { HttpError } from './tenant-route';
import { withTenant, type TenantTx } from './tenant-scope';

export const reviewActions = ['request_review', 'approve', 'return_to_draft', 'reopen'] as const;
export type ReviewAction = typeof reviewActions[number];

type Transition = { from: string; to: string; permission: CompanyPermission; independent: boolean; audit: string };
const transitions: Record<ReviewAction, Transition> = {
  request_review: { from: 'drafting', to: 'in_review', permission: 'bid:write', independent: false, audit: 'bid.review_requested' },
  approve: { from: 'in_review', to: 'approved', permission: 'bid:approve', independent: true, audit: 'bid.approved' },
  return_to_draft: { from: 'in_review', to: 'drafting', permission: 'bid:approve', independent: true, audit: 'bid.returned' },
  reopen: { from: 'approved', to: 'drafting', permission: 'bid:write', independent: false, audit: 'bid.reopened' },
};

export const openTaskStatuses = ['todo', 'in_progress'];

/**
 * What a reviewer reads, seen twice from the same rows: a fingerprint, which changes as
 * soon as the draft, a memoir section or a financial offer does, and the points left
 * open. The points shown to a person are therefore those of the revision they decide on.
 */
export async function readReviewState(tx: TenantTx, companyId: string, draft: { id: string; version: number }) {
  const sections = await tx.bidSection.findMany({ where: { companyId, bidDraftId: draft.id }, orderBy: { sectionKey: 'asc' }, select: { sectionKey: true, title: true, body: true, status: true, version: true } });
  const offers = await tx.financialOffer.findMany({ where: { companyId, bidDraftId: draft.id }, orderBy: { id: 'asc' }, select: { id: true, title: true, status: true, currentVersion: true } });
  const revision = createHash('sha256').update(JSON.stringify([
    draft.version, sections.map(({ sectionKey, version, status }) => [sectionKey, version, status]), offers.map(({ id, currentVersion, status }) => [id, currentVersion, status]),
  ])).digest('hex');

  const written = sections.filter(section => section.body.trim());
  const isWritten = (key: string) => written.some(section => section.sectionKey === key);
  const usual = new Set<string>(memoirSections.map(section => section.key));
  return {
    revision,
    points: {
      unvalidatedSections: written.filter(section => section.status !== 'validated').map(section => section.title || section.sectionKey),
      emptySections: [
        ...memoirSections.filter(section => !isWritten(section.key)).map(section => section.title),
        ...sections.filter(section => !usual.has(section.sectionKey) && !isWritten(section.sectionKey)).map(section => section.title || section.sectionKey),
      ],
      draftOffers: offers.filter(offer => offer.status !== 'validated').map(offer => offer.title),
    },
  };
}

export async function lastReviewRequester(tx: TenantTx, companyId: string, draftId: string) {
  const event = await tx.auditEvent.findFirst({
    where: { companyId, entityType: 'bid', entityId: draftId, action: transitions.request_review.audit },
    orderBy: { createdAt: 'desc' },
    select: { actorId: true },
  });
  return event?.actorId ?? null;
}

type ReviewInput = { companyId: string; draftId: string; action: ReviewAction; expectedVersion: number; expectedRevision?: string; comment?: string };

/**
 * Moves a draft through its review. The transition, its trace and the reviewer's
 * comment commit together. Approval is an internal decision: nothing is submitted.
 */
export function reviewBid(db: PrismaClient, userId: string, input: ReviewInput) {
  const rule = transitions[input.action];
  return withTenant(db, userId, input.companyId, rule.permission, async tx => {
    const where = { id: input.draftId, companyId: input.companyId };
    const stale = new HttpError(409, 'La candidature a changé depuis votre lecture. Rechargez-la avant de décider.');

    // The conditional update comes first: its row lock makes two simultaneous
    // decisions run one after the other, and the second one finds another version.
    const changed = await tx.bidDraft.updateMany({
      where: { ...where, stage: rule.from, version: input.expectedVersion },
      data: { stage: rule.to, version: { increment: 1 } },
    });
    if (changed.count !== 1) {
      if (!await tx.bidDraft.findFirst({ where, select: { id: true } })) throw new HttpError(404, 'Candidature introuvable.');
      throw stale;
    }
    const draft = await tx.bidDraft.findFirstOrThrow({ where });

    if (rule.independent) {
      if (draft.createdBy === userId) throw new HttpError(403, 'L’auteur de la candidature ne peut pas décider de sa propre revue.');
      if (input.action === 'approve' && await lastReviewRequester(tx, input.companyId, draft.id) === userId) {
        throw new HttpError(403, 'La personne qui a demandé la revue ne peut pas approuver la candidature.');
      }
    }
    const reviewed = () => readReviewState(tx, input.companyId, { id: draft.id, version: input.expectedVersion });
    // A review request may come without a revision; when it has one, it must still hold.
    if (input.action === 'request_review' && input.expectedRevision && (await reviewed()).revision !== input.expectedRevision) throw stale;
    let approved = {};
    if (input.action === 'approve') {
      const { revision, points } = await reviewed();
      if (input.expectedRevision !== revision) throw stale;
      const openTasks = await tx.bidTask.count({ where: { companyId: input.companyId, bidDraftId: draft.id, status: { in: openTaskStatuses } } });
      if (openTasks > 0) throw new HttpError(409, `Approbation impossible : ${openTasks} tâche(s) encore ouverte(s). Terminez-les ou annulez-les.`);
      // Open points do not block the decision. Their number is kept with it.
      approved = { contentRevision: revision, unvalidatedSections: points.unvalidatedSections.length, emptySections: points.emptySections.length, draftOffers: points.draftOffers.length };
    }

    const comment = input.comment?.trim();
    if (comment) await tx.bidComment.create({ data: { companyId: input.companyId, bidDraftId: draft.id, authorId: userId, body: comment } });
    await recordAudit(tx, {
      companyId: input.companyId, actorId: userId, entityType: 'bid', entityId: draft.id, action: rule.audit,
      details: { from: rule.from, to: rule.to, reviewedVersion: input.expectedVersion, ...approved },
    });
    return { stage: draft.stage, version: draft.version, submissionAuthorized: false as const };
  });
}
