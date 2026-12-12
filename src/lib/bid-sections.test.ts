/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BidSectionError, listSectionVersions, listValidatedSections, saveBidSection, validateBidSection, type SaveBidSectionInput } from './bid-sections';
import { unverifiedSentences } from './memoir-claims';
import { withCompanyScope } from './tenant-scope';

let dir: string, db: PrismaClient, own: string, other: string, draft: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tender360-sections-'));
  const url = 'file:' + join(dir, 'test.db');
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
  own = (await db.company.create({ data: { legalName: 'A', country: 'GN', profileJson: '{}' } })).id;
  other = (await db.company.create({ data: { legalName: 'B', country: 'GN', profileJson: '{}' } })).id;
  const notice = await db.tenderObservationVersion.create({ data: { identity: 'i', fingerprint: 'f', sourceId: 's', externalReference: 'r', provenance: 'demo', payloadJson: '{}', fetchedAt: new Date() } });
  draft = (await db.bidDraft.create({ data: { companyId: own, observationId: notice.id, title: 'Dossier', createdBy: 'alice' } })).id;
}, 60_000);
afterAll(async () => { await db.$disconnect(); await rm(dir, { recursive: true, force: true }); });

const save = (input: Partial<SaveBidSectionInput>) => withCompanyScope(db, input.companyId ?? own, tx => saveBidSection(tx, { companyId: own, bidDraftId: draft, sectionKey: 'methodology', body: 'Texte.', expectedVersion: 0, authorId: 'alice', origin: 'manual', ...input }));
async function code(work: Promise<unknown>) {
  try { await work; return 'accepted'; } catch (error) { return error instanceof BidSectionError ? error.code : String(error); }
}

test('a stale save is refused and returns the server text', async () => {
  expect(await save({ sectionKey: 'schedule', body: 'Version un.' })).toMatchObject({ conflict: false, section: { version: 1, title: 'Planning', status: 'draft' } });
  expect(await save({ sectionKey: 'schedule', body: 'Autre poste.', expectedVersion: 0, authorId: 'bob' })).toMatchObject({ conflict: true, server: { version: 1, body: 'Version un.' } });
  expect(await save({ sectionKey: 'schedule', body: 'Version deux.', expectedVersion: 1, origin: 'offline' })).toMatchObject({ conflict: false, section: { version: 2 } });
  // The reply was lost and the device sends the same edit again.
  expect(await save({ sectionKey: 'schedule', body: 'Version deux.', expectedVersion: 1, origin: 'offline' })).toMatchObject({ conflict: false, section: { version: 2 } });
  expect(await save({ sectionKey: 'execution_plan', expectedVersion: 3 })).toEqual({ conflict: true, server: null });
  const versions = await withCompanyScope(db, own, tx => listSectionVersions(tx, own, draft, 'schedule'));
  expect(versions.map(row => [row.version, row.origin])).toEqual([[2, 'offline'], [1, 'manual']]);
});

test('another company, an unknown draft and an approved draft cannot be written', async () => {
  expect(await code(save({ companyId: other }))).toBe('draft_not_found');
  expect(await code(save({ bidDraftId: 'missing' }))).toBe('draft_not_found');
  for (const stage of ['in_review', 'approved', 'archived']) {
    await db.bidDraft.update({ where: { id: draft }, data: { stage } });
    expect(await code(save({ sectionKey: 'references' }))).toBe('draft_locked');
  }
  await db.bidDraft.update({ where: { id: draft }, data: { stage: 'drafting' } });
  // An approval prepared on an earlier reading of the draft must fail: each save moves its version.
  const before = (await db.bidDraft.findUniqueOrThrow({ where: { id: draft } })).version;
  await save({ sectionKey: 'human_means', body: 'Deux ingénieurs.' });
  expect((await db.bidDraft.findUniqueOrThrow({ where: { id: draft } })).version).toBe(before + 1);
});

test('only approved content of the same company can be cited, word for word', async () => {
  const approved = await db.knowledgeContent.create({ data: { companyId: own, title: 'Pont', text: 'Pont de Kaloum livré en 2019. Réception sans réserve.', approved: true } });
  const pending = await db.knowledgeContent.create({ data: { companyId: own, title: 'Brouillon', text: 'Non relu.' } });
  const foreign = await db.knowledgeContent.create({ data: { companyId: other, title: 'Secret', text: 'Secret de B.', approved: true } });
  const cite = (contentId: string, quote: string) => JSON.stringify([{ source: 'knowledge', contentId, quote }]);
  for (const citationsJson of [cite(pending.id, 'Non relu.'), cite(foreign.id, 'Secret de B.'), cite(approved.id, 'Pont de Kaloum livré en 2020.'), 'not json']) {
    expect(await code(save({ sectionKey: 'references', citationsJson }))).toBe('invalid_citation');
  }
  const saved = await save({ sectionKey: 'references', body: 'Pont de Kaloum livré en 2019. Certifiés ISO 9001.', citationsJson: cite(approved.id, 'Pont de Kaloum livré en 2019.') });
  expect(saved).toMatchObject({ conflict: false, section: { unverified: ['Certifiés ISO 9001.'] } });

  const validate = (acceptUnverified: boolean) => withCompanyScope(db, own, tx => validateBidSection(tx, { companyId: own, bidDraftId: draft, sectionKey: 'references', expectedVersion: 1, reviewerId: 'bob', acceptUnverified }));
  expect(await code(validate(false))).toBe('unverified_claims');
  expect(await validate(true)).toMatchObject({ conflict: false, section: { status: 'validated', validatedBy: 'bob' } });
  expect((await withCompanyScope(db, own, tx => listValidatedSections(tx, own, draft))).map(section => section.sectionKey)).toEqual(['references']);

  // The approval is withdrawn: the next save flags the citation and cancels the validation.
  await db.knowledgeContent.update({ where: { id: approved.id }, data: { approved: false } });
  const edited = await save({ sectionKey: 'references', body: 'Pont de Kaloum livré en 2019.', expectedVersion: 1 });
  expect(edited).toMatchObject({ conflict: false, section: { status: 'draft', validatedBy: null, unverified: ['Référence retirée ou modifiée : Pont', 'Pont de Kaloum livré en 2019.'] } });
  expect(await withCompanyScope(db, own, tx => listValidatedSections(tx, own, draft))).toEqual([]);
});

test('a requirement can be cited only after a person validated it', async () => {
  const requirement = { id: 'r1', page: 3, quote: 'Le délai est de six mois.', review: 'pending' };
  const analysis = await db.daoAnalysis.create({ data: { companyId: own, bidDraftId: draft, fileName: 'dao.pdf', sha256: 'x', createdBy: 'alice', requirementsJson: JSON.stringify([requirement]) } });
  const citationsJson = JSON.stringify([{ source: 'dao', analysisId: analysis.id, requirementId: 'r1', page: 3, quote: 'Le délai est de six mois.' }]);
  expect(await code(save({ sectionKey: 'understanding', citationsJson }))).toBe('invalid_citation');
  await db.daoAnalysis.update({ where: { id: analysis.id }, data: { requirementsJson: JSON.stringify([{ ...requirement, review: 'validated' }]) } });
  expect(await save({ sectionKey: 'understanding', body: '- Le délai est de six mois.', citationsJson })).toMatchObject({ conflict: false, section: { unverified: [] } });
});

test('every save and validation leaves an audit event', async () => {
  const events = await db.auditEvent.findMany({ where: { companyId: own, entityType: 'bid_section' } });
  expect(events.filter(event => event.action === 'section.validated')).toHaveLength(1);
  expect(events.filter(event => event.action === 'section.saved')).toHaveLength(await db.bidSectionVersion.count({ where: { companyId: own } }));
});

test('a changed word makes a quoted sentence unverified', () => {
  const quote = 'Nous avons livré 12 ponts.\nEffectif : 40 personnes.';
  expect(unverifiedSentences('1. Nous avons livré 12 ponts.\n• Effectif : 40 personnes', [quote])).toEqual([]);
  expect(unverifiedSentences('Nous avons livré 13 ponts.', [quote])).toEqual(['Nous avons livré 13 ponts.']);
});
