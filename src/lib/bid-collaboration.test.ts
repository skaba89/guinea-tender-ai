/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createCompany, createNotice, createUser, openTestDatabase } from '../test-support/database';
import { createBidComment, createBidTask, deleteBidComment, getBidDetail, updateBidPlan, updateBidTask } from './bid-collaboration';
import { createBidDraft } from './bid-repository';
import { reviewBid, type ReviewAction } from './bid-review';
import { withCompanyScope } from './tenant-scope';

let database: Awaited<ReturnType<typeof openTestDatabase>>;
let ids: { companyId: string; author: string; approver: string; owner: string; viewer: string; outsider: string };

beforeAll(async () => {
  database = await openTestDatabase();
  const { admin } = database;
  const [author, approver, owner, viewer, outsider] = await Promise.all(['Auteur', 'Approbateur', 'Proprietaire', 'Lecteur', 'Etranger'].map(name => createUser(admin, name)));
  const company = await createCompany(admin, { [author.id]: 'member', [approver.id]: 'approver', [owner.id]: 'owner', [viewer.id]: 'viewer' });
  await createCompany(admin, { [outsider.id]: 'owner' });
  ids = { companyId: company.id, author: author.id, approver: approver.id, owner: owner.id, viewer: viewer.id, outsider: outsider.id };
}, 60000);
afterAll(() => database.close());

async function newDraft() {
  const notice = await createNotice(database.admin);
  return createBidDraft(database.db, ids.author, { companyId: ids.companyId, title: 'Offre reseau', observationId: notice.id });
}
async function decide(userId: string, draftId: string, action: ReviewAction, comment?: string) {
  const { draft, revision } = await getBidDetail(database.db, userId, ids.companyId, draftId);
  return reviewBid(database.db, userId, { companyId: ids.companyId, draftId, action, expectedVersion: draft.version, expectedRevision: revision, comment });
}
const auditActions = async (draftId: string) => (await withCompanyScope(database.db, ids.companyId, tx => tx.auditEvent.findMany({ where: { entityId: draftId }, orderBy: { createdAt: 'asc' } }))).map(event => event.action);

test('another company cannot read or change a dossier', async () => {
  const { db } = database, draft = await newDraft();
  await expect(getBidDetail(db, ids.outsider, ids.companyId, draft.id)).rejects.toThrow('Forbidden');
  const foreign = (await withForeignCompany()).companyId;
  await expect(getBidDetail(db, ids.outsider, foreign, draft.id)).rejects.toThrow('introuvable');
  await expect(createBidTask(db, ids.outsider, { id: randomUUID(), companyId: foreign, draftId: draft.id, title: 'x' })).rejects.toThrow('introuvable');
  await expect(reviewBid(db, ids.outsider, { companyId: foreign, draftId: draft.id, action: 'request_review', expectedVersion: 1 })).rejects.toThrow('introuvable');
});
async function withForeignCompany() {
  return database.admin.companyMembership.findFirstOrThrow({ where: { userId: ids.outsider } });
}

test('a viewer reads but does not write, and does not receive the audit trail', async () => {
  const { db } = database, draft = await newDraft();
  const detail = await getBidDetail(db, ids.viewer, ids.companyId, draft.id);
  expect(detail.audit).toBeNull();
  expect(detail.me.canWrite).toBe(false);
  await expect(createBidComment(db, ids.viewer, { id: randomUUID(), companyId: ids.companyId, draftId: draft.id, body: 'x' })).rejects.toThrow('Forbidden');
  await expect(createBidTask(db, ids.author, { id: randomUUID(), companyId: ids.companyId, draftId: draft.id, title: 'x', assigneeId: ids.viewer })).rejects.toThrow('ne peut pas travailler');
});

test('two members editing the same version: one wins, the other gets the server copy', async () => {
  const { db } = database, draft = await newDraft();
  const results = await Promise.allSettled([ids.author, ids.owner].map((userId, index) =>
    updateBidPlan(db, userId, { companyId: ids.companyId, draftId: draft.id, expectedVersion: 1, title: `Titre ${index}`, responsibleId: userId })));
  expect(results.filter(result => result.status === 'fulfilled').length).toBe(1);
  const refused = results.find(result => result.status === 'rejected') as PromiseRejectedResult;
  expect(refused.reason.status).toBe(409);
  expect(refused.reason.extra.server.version).toBe(2);
  expect((await auditActions(draft.id)).filter(action => action === 'bid.plan_updated').length).toBe(1);
});

test('the internal due date cannot be later than the official deadline', async () => {
  const draft = await newDraft();
  await expect(updateBidPlan(database.db, ids.author, { companyId: ids.companyId, draftId: draft.id, expectedVersion: 1, internalDueOn: '2099-01-01' })).rejects.toThrow('échéance interne');
});

test('tasks: one sub-level, replayed creation, stale update, open children', async () => {
  const { db } = database, draft = await newDraft(), id = randomUUID(), scope = { companyId: ids.companyId, draftId: draft.id };
  const task = await createBidTask(db, ids.author, { ...scope, id, title: 'Memoire', assigneeId: ids.approver });
  expect((await createBidTask(db, ids.author, { ...scope, id, title: 'Memoire' })).id).toBe(task.id);
  await expect(createBidTask(db, ids.owner, { ...scope, id, title: 'Autre' })).rejects.toThrow('déjà utilisé');
  const child = await createBidTask(db, ids.author, { ...scope, id: randomUUID(), title: 'Planning', parentId: id });
  await expect(createBidTask(db, ids.author, { ...scope, id: randomUUID(), title: 'Trop profond', parentId: child.id })).rejects.toThrow('sous-tâche');
  await expect(updateBidTask(db, ids.author, { companyId: ids.companyId, taskId: id, expectedVersion: 1, status: 'done' })).rejects.toThrow('ouverte');

  const updates = await Promise.allSettled([ids.author, ids.approver].map(userId => updateBidTask(db, userId, { companyId: ids.companyId, taskId: child.id, expectedVersion: 1, status: 'in_progress' })));
  expect(updates.filter(result => result.status === 'fulfilled').length).toBe(1);
  await updateBidTask(db, ids.author, { companyId: ids.companyId, taskId: id, expectedVersion: 1, status: 'cancelled' });
  expect((await getBidDetail(db, ids.author, ids.companyId, draft.id)).tasks.map(item => item.status)).toEqual(['cancelled', 'cancelled']);
});

test('a withdrawn comment is no longer served', async () => {
  const { db } = database, draft = await newDraft(), id = randomUUID();
  await createBidComment(db, ids.author, { id, companyId: ids.companyId, draftId: draft.id, body: 'Texte confidentiel' });
  await expect(deleteBidComment(db, ids.approver, { companyId: ids.companyId, commentId: id })).rejects.toThrow('Seul l’auteur');
  await deleteBidComment(db, ids.owner, { companyId: ids.companyId, commentId: id });
  expect(JSON.stringify((await getBidDetail(db, ids.author, ids.companyId, draft.id)).comments)).not.toContain('confidentiel');
});

test('review: independence, open tasks, trace, and no submission', async () => {
  const { db } = database, draft = await newDraft(), scope = { companyId: ids.companyId, draftId: draft.id };
  const taskId = randomUUID();
  await createBidTask(db, ids.author, { ...scope, id: taskId, title: 'Relecture' });
  await expect(decide(ids.approver, draft.id, 'approve')).rejects.toThrow('a changé');
  await decide(ids.author, draft.id, 'request_review');
  await expect(decide(ids.author, draft.id, 'approve')).rejects.toThrow('Forbidden');
  await expect(decide(ids.approver, draft.id, 'approve')).rejects.toThrow('tâche(s) encore ouverte(s)');
  expect((await getBidDetail(db, ids.approver, ids.companyId, draft.id)).draft.stage).toBe('in_review');
  await updateBidTask(db, ids.author, { companyId: ids.companyId, taskId, expectedVersion: 1, status: 'done' });
  const approved = await decide(ids.approver, draft.id, 'approve', 'Conforme');
  expect(approved).toEqual({ stage: 'approved', version: 3, submissionAuthorized: false });
  expect(await auditActions(draft.id)).toEqual(['bid.created', 'bid.task_created', 'bid.review_requested', 'bid.task_updated', 'bid.approved']);
  await decide(ids.author, draft.id, 'reopen');
  expect((await getBidDetail(db, ids.author, ids.companyId, draft.id)).draft.stage).toBe('drafting');
});

test('an owner cannot approve the dossier they created, nor the review they requested', async () => {
  const { db, admin } = database, notice = await createNotice(admin);
  const own = await createBidDraft(db, ids.owner, { companyId: ids.companyId, title: 'Offre', observationId: notice.id });
  await decide(ids.owner, own.id, 'request_review');
  await expect(decide(ids.owner, own.id, 'approve')).rejects.toThrow('propre revue');
  const other = await newDraft();
  await decide(ids.approver, other.id, 'request_review');
  await expect(decide(ids.approver, other.id, 'approve')).rejects.toThrow('demandé la revue');
  expect((await decide(ids.owner, other.id, 'approve')).stage).toBe('approved');
});

test('approval is refused when a section changed after the reviewer read it', async () => {
  const { db, admin } = database, draft = await newDraft();
  const section = await admin.bidSection.create({ data: { companyId: ids.companyId, bidDraftId: draft.id, sectionKey: 'contexte', body: 'v1', updatedBy: ids.author } });
  await decide(ids.author, draft.id, 'request_review');
  const read = await getBidDetail(db, ids.approver, ids.companyId, draft.id);
  await admin.bidSection.update({ where: { id: section.id }, data: { body: 'v2', version: 2 } });
  await expect(reviewBid(db, ids.approver, { companyId: ids.companyId, draftId: draft.id, action: 'approve', expectedVersion: read.draft.version, expectedRevision: read.revision })).rejects.toThrow('a changé');
});

test('two reviewers deciding at the same instant produce one decision and one trace', async () => {
  const { db } = database, draft = await newDraft();
  await decide(ids.author, draft.id, 'request_review');
  const read = await getBidDetail(db, ids.approver, ids.companyId, draft.id);
  const input = { companyId: ids.companyId, draftId: draft.id, expectedVersion: read.draft.version, expectedRevision: read.revision };
  const results = await Promise.allSettled([reviewBid(db, ids.approver, { ...input, action: 'approve' }), reviewBid(db, ids.owner, { ...input, action: 'return_to_draft' })]);
  expect(results.filter(result => result.status === 'fulfilled').length).toBe(1);
  expect((await auditActions(draft.id)).filter(action => ['bid.approved', 'bid.returned'].includes(action)).length).toBe(1);
});

test('open points are shown before a decision, do not block it, and are counted in its trace', async () => {
  const { db, admin } = database, draft = await newDraft(), { companyId } = ids;
  const write = (sectionKey: string, body: string, status: string, title = '') => admin.bidSection.create({ data: { companyId, bidDraftId: draft.id, sectionKey, title, body, status, updatedBy: ids.author } });
  await write('understanding', 'Texte relu', 'validated');
  await write('methodology', 'Texte non relu', 'draft', 'Méthodologie');
  await write('schedule', '  ', 'draft', 'Planning');
  const offer = await admin.financialOffer.create({ data: { companyId, bidDraftId: draft.id, title: 'Offre a 918273 GNF', currentVersion: 1, createdBy: ids.author } });
  await admin.financialOffer.create({ data: { companyId, title: 'Sans candidature', currentVersion: 1, createdBy: ids.author } });

  const read = async (userId: string) => getBidDetail(db, userId, companyId, draft.id);
  const { points } = await read(ids.author);
  expect(points).toMatchObject({ unvalidatedSections: ['Méthodologie'], draftOffers: ['Offre a 918273 GNF'], hasDraftOffer: true });
  expect(points.emptySections).toContain('Planning');
  expect(points.emptySections).toHaveLength(6);
  // Without access to the finances: an offer is unfinished, and nothing else.
  const seen = await read(ids.viewer);
  expect(seen.points).toMatchObject({ draftOffers: null, hasDraftOffer: true });
  expect(JSON.stringify(seen)).not.toContain('918273');

  await decide(ids.author, draft.id, 'request_review');
  const decision = await read(ids.approver);
  const approve = (revision: string) => reviewBid(db, ids.approver, { companyId, draftId: draft.id, action: 'approve', expectedVersion: decision.draft.version, expectedRevision: revision });
  // A status alone belongs to the revision: the points read would no longer be the right ones.
  await admin.financialOffer.update({ where: { id: offer.id }, data: { status: 'validated' } });
  await expect(approve(decision.revision)).rejects.toThrow('a changé');
  await admin.financialOffer.update({ where: { id: offer.id }, data: { status: 'draft' } });
  expect((await approve(decision.revision)).stage).toBe('approved');
  const trace = (await read(ids.approver)).audit!.find(event => event.action === 'bid.approved')!;
  expect(JSON.parse(trace.detailsJson)).toMatchObject({ contentRevision: decision.revision, unvalidatedSections: 1, emptySections: 6, draftOffers: 1 });
});

test('a review is not requested on a content that changed after it was read', async () => {
  const { db, admin } = database, draft = await newDraft(), { companyId } = ids;
  const read = await getBidDetail(db, ids.author, companyId, draft.id), request = { companyId, draftId: draft.id, action: 'request_review' as const, expectedVersion: read.draft.version };
  await admin.financialOffer.create({ data: { companyId, bidDraftId: draft.id, title: 'Offre tardive', currentVersion: 1, createdBy: ids.author } });
  await expect(reviewBid(db, ids.author, { ...request, expectedRevision: read.revision })).rejects.toThrow('a changé');
  expect((await reviewBid(db, ids.author, request)).stage).toBe('in_review');
});
