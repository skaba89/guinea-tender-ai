/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { POST as attach } from '../app/api/dao/analyses/attach/route';
import { POST as remove } from '../app/api/dao/analyses/delete/route';
import { GET as detail } from '../app/api/dao/analyses/detail/route';
import { POST as review } from '../app/api/dao/analyses/review/route';
import { GET as list, POST as upload } from '../app/api/dao/analyses/route';
import { POST as step } from '../app/api/dao/analyses/step/route';
import { analyseNextBatch, attachAnalysis, DaoAnalysisError, deleteAnalysis, pastePage, readPage, reviewRequirements, storeReadPages } from './dao-analysis';
import { GatewayError, type GatewayAnswer } from './dsig-gateway';
import { withCompanyScope } from './tenant-scope';
import { openTestDatabase } from '../test-support/database';

let db: PrismaClient, admin: PrismaClient, close: () => Promise<void>, own: string, other: string;
beforeAll(async () => {
  ({ db, admin, close } = await openTestDatabase());
  own = (await admin.company.create({ data: { legalName: 'A', country: 'GN', profileJson: '{}' } })).id;
  other = (await admin.company.create({ data: { legalName: 'B', country: 'GN', profileJson: '{}' } })).id;
}, 60_000);
afterAll(() => close());

let files = 0;
const page = (number: number, text: string) => ({ page: number, text, method: 'text_layer', confidence: null, reason: null });
const store = (pages: ReturnType<typeof page>[], patch: Partial<Parameters<typeof storeReadPages>[1]> = {}) => withCompanyScope(db, own, tx => storeReadPages(tx, {
  companyId: own, userId: 'alice', bidDraftId: null, analysisId: null, fileName: 'dao.pdf', bytes: new TextEncoder().encode(`fichier ${files++}`), pages, readMs: 12, ...patch,
}));
const scope = (id: string) => ({ companyId: own, userId: 'alice', id });
const says = (text: string) => async (): Promise<GatewayAnswer> => ({ model: 'essai', text, requestId: null, promptTokens: 10, completionTokens: 3, elapsedMs: 40 });
async function code(work: Promise<unknown>) {
  try { await work; return 'accepted'; } catch (error) { return error instanceof DaoAnalysisError ? error.code : String(error); }
}
const longPage = (number: number) => page(number, Array.from({ length: 25 }, (_, index) => `- Le candidat doit fournir la pièce ${number}.${index} ${'x'.repeat(100)}`).join('\n'));

test('the model designates passages, word rules complete it and every quote is verbatim', async () => {
  const stored = await store([page(1, 'Présentation du projet.\nLe candidat doit fournir une attestation fiscale.'), page(2, 'Deux camions-bennes sur le chantier.')]);
  const done = await analyseNextBatch(db, scope(stored.id), { useModel: true, ask: says('3:T:O') });
  expect(done).toMatchObject({ status: 'review', engine: 'dsig-gateway', model: 'essai', metrics: { modelCalls: 1, promptTokens: 10, slowestCallMs: 40 } });
  expect(done.requirements.map(item => [item.page, item.quote, item.origin, item.section, item.mandatory, item.review])).toEqual([
    [1, 'Le candidat doit fournir une attestation fiscale.', 'rule', 'administrative', 'yes', 'pending'],
    [2, 'Deux camions-bennes sur le chantier.', 'model', 'technical', 'yes', 'pending'],
  ]);
  expect(await admin.auditEvent.count({ where: { entityId: stored.id, action: 'dao.analysed' } })).toBe(1);
});

test('a failure keeps the work done, the analysis resumes at the same batch and works without any model', async () => {
  const stored = await store([longPage(1), longPage(2)]);
  expect(stored.batches).toBeGreaterThan(1);
  const first = await analyseNextBatch(db, scope(stored.id), { useModel: true, ask: says('1:A:O') });
  expect(first.metrics.nextBatch).toBe(1);
  const failed = await analyseNextBatch(db, scope(stored.id), { useModel: true, ask: async () => { throw new GatewayError('timeout'); } });
  expect(failed).toMatchObject({ errorCode: 'timeout', running: false, metrics: { nextBatch: 1, gatewayFailures: 1 } });
  expect(failed.requirements.length).toBe(first.requirements.length);
  const unusable = await analyseNextBatch(db, scope(stored.id), { useModel: true, ask: says('Je ne sais pas') });
  expect(unusable).toMatchObject({ errorCode: null, metrics: { nextBatch: 2, invalidAnswers: 1 } });
  let last = unusable;
  while (last.status !== 'review') last = await analyseNextBatch(db, scope(stored.id), { useModel: false });
  expect(last.requirements.length).toBe(50);
  expect(new Set(last.requirements.map(item => item.quote)).size).toBe(50);
});

test('the quota is reserved before the model is called, again on later batches, and a refusal calls nothing', async () => {
  const stored = await store(Array.from({ length: 14 }, (_, index) => longPage(index + 1)));
  expect(stored.batches).toBeGreaterThan(10);
  let calls = 0, units = 1;
  const options = { useModel: true, reserve: async () => units-- > 0, ask: async () => { calls++; return says('AUCUNE')(); } };
  let last = await analyseNextBatch(db, scope(stored.id), options);
  while (!last.errorCode) last = await analyseNextBatch(db, scope(stored.id), options);
  expect(last).toMatchObject({ errorCode: 'quota', metrics: { nextBatch: 10, modelCalls: 10 } });
  expect(calls).toBe(10);
});

test('an outage of the Gateway consumes a single unit, however many times the analysis is resumed', async () => {
  const stored = await store([longPage(1)]);
  let reserved = 0, failures = 3;
  const options = { useModel: true, reserve: async () => { reserved++; return true; }, ask: async () => { if (failures-- > 0) throw new GatewayError('unavailable'); return says('AUCUNE')(); } };
  for (let attempt = 0; attempt < 3; attempt++) expect(await analyseNextBatch(db, scope(stored.id), options)).toMatchObject({ errorCode: 'unavailable', metrics: { nextBatch: 0 } });
  expect(await analyseNextBatch(db, scope(stored.id), options)).toMatchObject({ errorCode: null, metrics: { nextBatch: 1, gatewayFailures: 3 } });
  expect(reserved).toBe(1);
});

test('two calls at once never analyse the same batch', async () => {
  const stored = await store([page(1, 'Le candidat doit signer son offre.')]);
  let release = () => {};
  const waiting = new Promise<void>(resolve => { release = resolve; });
  let started = () => {};
  const inside = new Promise<void>(resolve => { started = resolve; });
  const slow = analyseNextBatch(db, scope(stored.id), { useModel: true, ask: async () => { started(); await waiting; return says('AUCUNE')(); } });
  await inside;
  expect(await code(analyseNextBatch(db, scope(stored.id), { useModel: false }))).toBe('busy');
  release();
  expect((await slow).requirements.length).toBe(1);
});

test('a long document arrives in several files, each once, with continuous page numbers', async () => {
  const bytes = new TextEncoder().encode('partie 1');
  const stored = await store([page(1, 'Le candidat doit signer.')], { bytes });
  expect(await code(store([page(1, 'x')], { bytes, analysisId: stored.id }))).toBe('duplicate_file');
  const both = await store([page(1, 'Le candidat doit joindre ses statuts.')], { analysisId: stored.id });
  expect(both.pages.map(item => [item.page, item.part])).toEqual([[1, 0], [2, 1]]);
  expect(await code(store(Array.from({ length: 299 }, (_, index) => page(index + 1, 'x')), { analysisId: stored.id }))).toBe('too_many_pages');
  expect(await withCompanyScope(db, own, tx => readPage(tx, own, stored.id, 2))).toEqual({ page: 2, text: 'Le candidat doit joindre ses statuts.', remaining: [{ text: 'Le candidat doit joindre ses statuts.', title: 'Le candidat doit joindre ses statuts.', section: 'administrative', mandatory: 'yes' }] });
});

test('decisions are human, traced, and refused on a stale screen', async () => {
  const stored = await store([page(1, 'Le candidat doit fournir une attestation fiscale.')]);
  const ready = await analyseNextBatch(db, scope(stored.id), { useModel: false });
  const [item] = ready.requirements;
  const decide = (revision: number, change: object, add?: Parameters<typeof reviewRequirements>[1]['add']) => withCompanyScope(db, own, tx => reviewRequirements(tx, { companyId: own, userId: 'bob', id: stored.id, revision, changes: Object.keys(change).length ? [{ id: item.id, ...change }] : [], add }));
  expect(await code(decide(ready.revision, { compliance: 'met' }))).toBe('not_validated');
  const validated = await decide(ready.revision, { review: 'validated', title: 'Attestation fiscale' });
  expect(validated.requirements[0]).toMatchObject({ review: 'validated', reviewedBy: 'bob', title: 'Attestation fiscale', quote: item.quote });
  expect(await code(decide(ready.revision, { review: 'rejected' }))).toBe('conflict');
  expect(validated.summary).toMatchObject({ validated: 1, toJustify: 1, unmet: 0 });
  const optional = await decide(validated.revision, { mandatory: 'no' });
  const back = await decide(optional.revision, { mandatory: 'yes' });
  const traces = await admin.auditEvent.findMany({ where: { entityId: stored.id, action: 'dao.mandatory_changed' }, orderBy: { createdAt: 'asc' } });
  expect(traces.map(trace => [trace.actorId, JSON.parse(trace.detailsJson)])).toEqual([['bob', { requirementId: item.id, from: 'yes', to: 'no' }], ['bob', { requirementId: item.id, from: 'no', to: 'yes' }]]);
  const foreign = await admin.knowledgeContent.create({ data: { companyId: other, title: 'B', text: 'texte', approved: true } });
  const unapproved = await admin.knowledgeContent.create({ data: { companyId: own, title: 'A', text: 'texte' } });
  for (const id of [foreign.id, unapproved.id]) expect(await code(decide(back.revision, { evidence: { kind: 'knowledge', id } }))).toBe('evidence_not_found');
  const proof = await admin.vaultDocument.create({ data: { companyId: own, kind: 'tax', label: 'Quitus fiscal', createdBy: 'alice' } });
  const justified = await decide(back.revision, { compliance: 'met', evidence: { kind: 'vault', id: proof.id } });
  expect(justified.requirements[0].evidence).toEqual({ kind: 'vault', id: proof.id, label: 'Quitus fiscal' });
  expect(justified.summary.toJustify).toBe(0);
  const manual = { title: 'Caution', section: 'financial' as const, mandatory: 'yes' as const, page: 1 };
  expect(await code(decide(justified.revision, {}, { ...manual, quote: 'Une caution de 2 %' }))).toBe('quote_not_found');
  expect((await decide(justified.revision, {}, { ...manual, quote: 'une  attestation fiscale' })).requirements[1]).toMatchObject({ origin: 'manual', compared: true, review: 'validated' });
});

test('a requirement whose character is unknown blocks like a mandatory one until it is justified', async () => {
  const stored = await store([page(1, 'Joindre les références techniques.')]);
  const ready = await analyseNextBatch(db, scope(stored.id), { useModel: false });
  expect(ready.requirements[0]).toMatchObject({ mandatory: 'unknown', review: 'pending', evidence: null });
  const change = (revision: number, patch: object) => withCompanyScope(db, own, tx => reviewRequirements(tx, { companyId: own, userId: 'bob', id: stored.id, revision, changes: [{ id: ready.requirements[0].id, ...patch }] }));
  const validated = await change(ready.revision, { review: 'validated' });
  expect(validated.summary.toJustify).toBe(1);
  expect((await change(validated.revision, { compliance: 'unmet' })).summary.unmet).toBe(1);
});

test('a document that was not read accepts typed requirements, marked as not compared', async () => {
  const bytes = new TextEncoder().encode('numérisé');
  const stored = await store([], { bytes });
  expect(stored).toMatchObject({ status: 'manual', batches: 0 });
  const typed = await withCompanyScope(db, own, tx => reviewRequirements(tx, { companyId: own, userId: 'alice', id: stored.id, revision: stored.revision, changes: [], add: { title: 'Caution', section: 'financial', mandatory: 'yes', page: 7, quote: 'Caution de soumission de 2 %.' } }));
  expect(typed.requirements[0]).toMatchObject({ page: 7, compared: false, origin: 'manual' });
  expect(await store([page(1, 'Le candidat doit signer.')], { bytes, analysisId: stored.id })).toMatchObject({ status: 'pending', requirements: [{ compared: false }] });
});

test('without the reading service, a pasted page is searched and its quotes are compared', async () => {
  const bytes = new TextEncoder().encode('sans service');
  const stored = await store([], { bytes });
  const paste = (number: number, text: string) => withCompanyScope(db, own, tx => pastePage(tx, { companyId: own, userId: 'alice', id: stored.id, page: number, text }));
  const add = (revision: number, number: number, quote: string) => withCompanyScope(db, own, tx => reviewRequirements(tx, { companyId: own, userId: 'alice', id: stored.id, revision, changes: [], add: { title: 'Ajout', section: 'technical', mandatory: 'yes', page: number, quote } }));
  await paste(4, 'Le candidat doit joindre ses statuts. Le bureau est ouvert le lundi.');
  const second = await paste(2, 'Le candidat doit signer son offre.');
  expect(second).toMatchObject({ status: 'manual', engine: 'rules', metrics: { modelCalls: 0 } });
  expect(second.pages.map(item => item.page)).toEqual([2, 4]);
  expect(second.requirements.map(item => [item.page, item.quote, item.review, item.compared, item.origin])).toEqual([
    [4, 'Le candidat doit joindre ses statuts.', 'pending', true, 'rule'], [2, 'Le candidat doit signer son offre.', 'pending', true, 'rule'],
  ]);
  const fixed = await paste(2, 'Le candidat doit signer et dater son offre.');
  expect(fixed.requirements.filter(item => item.page === 2).map(item => item.quote)).toEqual(['Le candidat doit signer et dater son offre.']);
  expect(await code(add(fixed.revision, 2, 'Une phrase absente.'))).toBe('quote_not_found');
  const typed = await add(fixed.revision, 2, 'dater son offre');
  expect(typed.requirements.at(-1)).toMatchObject({ page: 2, compared: true });
  expect(await code(paste(2, 'Autre texte.'))).toBe('page_reviewed');
  expect((await add(typed.revision, 9, 'Passage d’une page non collée.')).requirements.at(-1)).toMatchObject({ page: 9, compared: false });
  const read = await store([page(1, 'Le candidat doit fournir un plan.')], { bytes, analysisId: stored.id });
  expect(read).toMatchObject({ status: 'pending', metrics: { nextBatch: 0 }, pages: [{ page: 1, method: 'text_layer' }] });
  expect(read.requirements.map(item => item.review)).toEqual(['validated', 'validated']);
  expect(await code(paste(1, 'x'))).toBe('read_automatically');
});

test('what the search left aside is counted, proposed word for word and added only by a person', async () => {
  const stored = await store([page(1, 'Le candidat doit signer son offre. Garantie  de deux ans\nsur les pièces. Le bureau ouvre le lundi.'), page(2, 'Deux camions de dix tonnes.')]);
  const ready = await analyseNextBatch(db, scope(stored.id), { useModel: false });
  expect(ready.requirements).toHaveLength(1);
  expect(ready.pages.map(item => item.remaining)).toEqual([2, 1]);
  const open = () => withCompanyScope(db, own, tx => readPage(tx, own, stored.id, 1));
  const [passage, other] = (await open()).remaining;
  expect(passage).toEqual({ text: 'Garantie de deux ans sur les pièces.', title: 'Garantie de deux ans sur les pièces.', section: 'administrative', mandatory: 'unknown' });
  const review = (revision: number, change: object) => withCompanyScope(db, own, tx => reviewRequirements(tx, { companyId: own, userId: 'alice', id: stored.id, revision, changes: [], ...change }));
  const added = await review(ready.revision, { add: { title: passage.title, section: 'technical', mandatory: 'yes', page: 1, quote: passage.text } });
  expect(added.requirements.at(-1)).toMatchObject({ page: 1, quote: passage.text, section: 'technical', origin: 'manual', compared: true });
  expect(added.pages.map(item => item.remaining)).toEqual([1, 1]);
  expect((await open()).remaining.map(item => item.text)).toEqual([other.text]);
  // A rejected requirement has been read by a person; a partial quote leaves its passage to browse.
  const rejected = await review(added.revision, { changes: [{ id: ready.requirements[0].id, review: 'rejected' }] });
  expect(rejected.pages[0].remaining).toBe(1);
  const partial = await review(rejected.revision, { add: { title: 'Camions', section: 'technical', mandatory: 'yes', page: 2, quote: 'Deux camions' } });
  expect(partial.pages[1].remaining).toBe(1);
});

test('requirements are frozen with the bid they belong to', async () => {
  const notice = await admin.tenderObservationVersion.create({ data: { identity: crypto.randomUUID(), fingerprint: 'f', sourceId: 's', externalReference: 'r', provenance: 'demo', payloadJson: '{}', fetchedAt: new Date() } });
  const draft = await admin.bidDraft.create({ data: { companyId: own, observationId: notice.id, title: 'Dossier', createdBy: 'alice' } });
  const stored = await store([longPage(1), longPage(2)], { bidDraftId: draft.id });
  const ready = await analyseNextBatch(db, scope(stored.id), { useModel: false });
  const validate = () => withCompanyScope(db, own, tx => reviewRequirements(tx, { companyId: own, userId: 'bob', id: stored.id, revision: ready.revision, changes: [{ id: ready.requirements[0].id, review: 'validated' }] }));
  for (const stage of ['in_review', 'approved']) {
    await admin.bidDraft.update({ where: { id: draft.id }, data: { stage } });
    expect(await code(validate())).toBe('draft_locked');
    expect(await code(analyseNextBatch(db, scope(stored.id), { useModel: false }))).toBe('draft_locked');
    expect(await code(store([page(1, 'x')], { analysisId: stored.id }))).toBe('draft_locked');
    expect(await code(withCompanyScope(db, own, tx => deleteAnalysis(tx, { companyId: own, userId: 'alice', id: stored.id })))).toBe('draft_locked');
  }
  const before = await admin.bidDraft.update({ where: { id: draft.id }, data: { stage: 'drafting' } });
  expect(await code(validate())).toBe('accepted');
  expect((await admin.bidDraft.findUniqueOrThrow({ where: { id: draft.id } })).version).toBe(before.version + 1);
});

test('an analysis received without a bid is attached once, to a bid of the company still being written', async () => {
  const notice = await admin.tenderObservationVersion.create({ data: { identity: crypto.randomUUID(), fingerprint: 'f', sourceId: 's', externalReference: 'r', provenance: 'demo', payloadJson: '{}', fetchedAt: new Date() } });
  const bid = (companyId: string, stage = 'drafting') => admin.bidDraft.create({ data: { companyId, observationId: notice.id, title: 'Dossier', createdBy: 'alice', stage } });
  const [target, second, reviewed, approved, foreign] = [await bid(own), await bid(own), await bid(own, 'in_review'), await bid(own, 'approved'), await bid(other)];
  const stored = await store([page(1, 'Le candidat doit signer.')]);
  const to = (bidDraftId: string, revision = stored.revision, companyId = own) => withCompanyScope(db, companyId, tx => attachAnalysis(tx, { companyId, userId: 'bob', id: stored.id, revision, bidDraftId }));

  expect(await code(to(foreign.id))).toBe('draft_not_found');
  expect(await code(to(foreign.id, stored.revision, other))).toBe('not_found');
  expect(await code(to(reviewed.id))).toBe('draft_locked');
  expect(await code(to(approved.id))).toBe('draft_locked');
  expect(await code(to(target.id, stored.revision - 1))).toBe('conflict');
  expect((await admin.daoAnalysis.findUniqueOrThrow({ where: { id: stored.id } })).bidDraftId).toBeNull();
  expect(await admin.auditEvent.count({ where: { entityId: stored.id, action: 'dao.attached' } })).toBe(0);

  const results = await Promise.all([code(to(target.id)), code(to(target.id))]);
  expect(results.sort()).toEqual(['accepted', 'already_attached']);
  // Neither moved nor attached again, even with the current revision.
  for (const id of [target.id, second.id]) expect(await code(to(id, stored.revision + 1))).toBe('already_attached');
  const row = await admin.daoAnalysis.findUniqueOrThrow({ where: { id: stored.id } });
  expect(row.bidDraftId).toBe(target.id);
  // An approval prepared from an earlier reading of the bid no longer applies.
  expect((await admin.bidDraft.findUniqueOrThrow({ where: { id: target.id } })).version).toBe(target.version + 1);
  const events = await admin.auditEvent.findMany({ where: { entityId: stored.id, action: 'dao.attached' } });
  expect(events.map(event => [event.companyId, event.actorId])).toEqual([[own, 'bob']]);
});

test('another company sees, analyses and deletes nothing', async () => {
  const stored = await store([page(1, 'Le candidat doit signer.')]);
  expect(await code(analyseNextBatch(db, { companyId: other, userId: 'carol', id: stored.id }, { useModel: false }))).toBe('not_found');
  expect(await code(withCompanyScope(db, other, tx => deleteAnalysis(tx, { companyId: other, userId: 'carol', id: stored.id })))).toBe('not_found');
  expect(await code(withCompanyScope(db, own, tx => deleteAnalysis(tx, { companyId: own, userId: 'alice', id: stored.id })))).toBe('accepted');
});

test('routes refuse a foreign origin and a missing session before any work', async () => {
  const previous = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = 'https://app.invalid';
  const request = (path: string, origin?: string) => new NextRequest(`https://app.invalid/api/dao/analyses${path}`, origin ? { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' } : {});
  try {
    for (const route of [upload, step, review, remove, attach]) {
      const refused = await route(request('', 'https://other.invalid'));
      expect(refused.status).toBe(403);
      expect(refused.headers.get('cache-control')).toBe('no-store');
      expect((await route(request('', 'https://app.invalid'))).status).toBe(401);
    }
    expect((await list(request('?companyId=a'))).status).toBe(401);
    expect((await detail(request('/detail?companyId=a&id=b'))).status).toBe(401);
  } finally { if (previous === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previous; }
});
