/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { POST as generate } from '../app/api/memoir/generate/route';
import { GET as memoir } from '../app/api/memoir/route';
import { POST as save } from '../app/api/memoir/save/route';
import { POST as validate } from '../app/api/memoir/validate/route';
import { GET as versions } from '../app/api/memoir/versions/route';
import { saveBidSection } from './bid-sections';
import { readMemoir, rejectConflict } from './memoir-workspace';
import { withCompanyScope } from './tenant-scope';
import { openTestDatabase } from '../test-support/database';

let db: PrismaClient, admin: PrismaClient, close: () => Promise<void>, own: string, other: string, draft: string;
beforeAll(async () => {
  ({ db, admin, close } = await openTestDatabase());
  own = (await admin.company.create({ data: { legalName: 'A', country: 'GN', profileJson: '{}' } })).id;
  other = (await admin.company.create({ data: { legalName: 'B', country: 'GN', profileJson: '{}' } })).id;
  const notice = await admin.tenderObservationVersion.create({ data: { identity: crypto.randomUUID(), fingerprint: 'f', sourceId: 's', externalReference: 'r', provenance: 'demo', payloadJson: '{}', fetchedAt: new Date() } });
  draft = (await admin.bidDraft.create({ data: { companyId: own, observationId: notice.id, title: 'Dossier', createdBy: 'alice' } })).id;
}, 60_000);
afterAll(() => close());

test('the editor receives only approved texts and validated requirements of this bid', async () => {
  await admin.knowledgeContent.createMany({ data: [
    { companyId: own, title: 'Approuvé', text: 'Pont livré.', approved: true }, { companyId: own, title: 'En attente', text: 'Non relu.' }, { companyId: other, title: 'Autre', text: 'Secret.', approved: true },
  ] });
  const requirement = (id: string, review: string) => ({ id, title: id, section: 'technical', mandatory: 'yes', page: 2, quote: `Exigence ${id}`, review, compliance: 'unknown', evidence: null });
  const requirementsJson = JSON.stringify([requirement('r1', 'validated'), requirement('r2', 'pending'), requirement('r3', 'rejected')]);
  await admin.daoAnalysis.createMany({ data: [{ companyId: own, bidDraftId: draft, fileName: 'dao.pdf', sha256: 'a', createdBy: 'alice', requirementsJson }, { companyId: own, fileName: 'autre.pdf', sha256: 'b', createdBy: 'alice', requirementsJson }] });
  const result = await withCompanyScope(db, own, tx => readMemoir(tx, own, draft));
  expect(result.contents.map(item => item.title)).toEqual(['Approuvé']);
  expect(result.requirements.map(item => [item.fileName, item.id])).toEqual([['dao.pdf', 'r1']]);
  expect(result.sections.map(item => [item.status, item.version])).toEqual(Array(8).fill(['empty', 0]));
  await expect(withCompanyScope(db, other, tx => readMemoir(tx, other, draft))).rejects.toThrow('draft_not_found');
});

test('a conflict answers 409 with the text of the other person', async () => {
  const write = (body: string) => withCompanyScope(db, own, tx => saveBidSection(tx, { companyId: own, bidDraftId: draft, sectionKey: 'references', body, expectedVersion: 0, authorId: 'alice', origin: 'manual' }));
  expect(rejectConflict(await write('Premier.')).conflict).toBe(false);
  const second = await write('Second.');
  try { rejectConflict(second); throw new Error('accepted'); } catch (error) { expect(error).toMatchObject({ status: 409, extra: { code: 'version_conflict', server: { body: 'Premier.', version: 1 } } }); }
});

test('routes refuse a foreign origin and a missing session before any work', async () => {
  const previous = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = 'https://app.invalid';
  const post = (origin: string) => new NextRequest('https://app.invalid/api/memoir', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  try {
    for (const route of [save, validate, generate]) {
      expect((await route(post('https://other.invalid'))).status).toBe(403);
      expect((await route(post('https://app.invalid'))).status).toBe(401);
    }
    for (const route of [memoir, versions]) expect((await route(new NextRequest('https://app.invalid/api/memoir?companyId=a&bidDraftId=b&sectionKey=c'))).status).toBe(401);
  } finally { if (previous === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previous; }
});
