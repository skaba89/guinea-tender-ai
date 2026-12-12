/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getCompanyCockpit } from './company-cockpit';
import { createCompanyForUser, readCompanyProfile, StaleProfileError, updateCompanyProfile } from './company-repository';
import { TenantForbiddenError } from './tenant-scope';

const now = new Date('2026-12-12T10:00:00Z');
const profile = { legalName: 'Alpha', country: 'GN', sectors: ['IT'], skills: [], operatingCountries: ['GN'], references: [] };
let dir: string, db: PrismaClient, owner: string, viewer: string, stranger: string, companyId: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tender360-cockpit-'));
  const url = 'file:' + join(dir, 'test.db');
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
  [owner, viewer, stranger] = await Promise.all(['owner', 'viewer', 'stranger'].map(async name => (await db.user.create({ data: { email: `${name}@example.invalid` } })).id));
  companyId = (await createCompanyForUser(db, owner, profile)).id;
  const foreign = (await createCompanyForUser(db, stranger, { ...profile, legalName: 'Beta' })).id;
  await db.companyMembership.create({ data: { companyId, userId: viewer, role: 'viewer' } });
  const notice = { sourceId: 's', externalReference: 'r', title: 'Avis', issuer: 'i', sourceUrl: 'https://example.invalid/', country: 'GN', fetchedAt: now.toISOString(), publishedAt: null, deadlineAt: '2026-12-20T10:00:00Z', status: 'open', provenance: 'verified_source' };
  const observation = await db.tenderObservationVersion.create({ data: { identity: 'x', fingerprint: 'x', sourceId: 's', externalReference: 'r', provenance: 'verified_source', payloadJson: JSON.stringify(notice), fetchedAt: now } });
  const draft = await db.bidDraft.create({ data: { companyId, observationId: observation.id, title: 'Dossier', createdBy: viewer, stage: 'in_review', internalDueOn: '2026-12-11' } });
  await db.bidDraft.create({ data: { companyId, observationId: observation.id, title: 'Mon dossier', createdBy: owner, stage: 'in_review' } });
  await db.bidTask.createMany({ data: [
    { companyId, bidDraftId: draft.id, title: 'Retard', dueOn: '2026-12-11', createdBy: owner, assigneeId: owner },
    { companyId, bidDraftId: draft.id, title: 'Faite', dueOn: '2026-12-01', status: 'done', createdBy: owner },
    { companyId, bidDraftId: draft.id, title: 'Aujourd’hui', dueOn: '2026-12-12', createdBy: owner },
  ] });
  await db.vaultDocument.createMany({ data: [
    { companyId, kind: 'a', label: 'a', expiresOn: '2026-12-11', createdBy: owner },
    { companyId, kind: 'b', label: 'b', expiresOn: '2026-12-12', createdBy: owner },
    { companyId: foreign, kind: 'c', label: 'c', expiresOn: '2026-12-11', createdBy: stranger },
  ] });
}, 60000);
afterAll(async () => { await db?.$disconnect(); await rm(dir, { recursive: true, force: true }); });

test('counts only this company, and not the reviewer’s own draft', async () => {
  const cockpit = await getCompanyCockpit(db, owner, companyId, now);
  expect(cockpit.stages).toEqual({ in_review: 2 });
  expect(cockpit.awaitingMyApproval).toBe(1);
  expect(cockpit.tasks).toEqual({ overdue: 1, dueSoon: 1, mine: 1 });
  expect(cockpit.documents).toEqual({ total: 2, expired: 1, expiring: 1 });
  expect(cockpit.deadlines[0]).toMatchObject({ title: 'Dossier', internal: true, overdue: true });
  expect(cockpit.deadlines[1]).toMatchObject({ title: 'Mon dossier', internal: false, overdue: false });
});

test('a viewer gets no figure on files or approvals, a stranger gets nothing', async () => {
  const cockpit = await getCompanyCockpit(db, viewer, companyId, now);
  expect(cockpit.documents).toBeNull();
  expect(cockpit.awaitingMyApproval).toBeNull();
  await expect(getCompanyCockpit(db, stranger, companyId, now)).rejects.toBeInstanceOf(TenantForbiddenError);
});

test('profile updates need the owner, the current version, and leave a trace', async () => {
  const { updatedAt } = await readCompanyProfile(db, viewer, companyId);
  await expect(updateCompanyProfile(db, viewer, companyId, updatedAt, profile)).rejects.toBeInstanceOf(TenantForbiddenError);
  await updateCompanyProfile(db, owner, companyId, updatedAt, { ...profile, legalName: 'Alpha 2' });
  await expect(updateCompanyProfile(db, owner, companyId, updatedAt, { ...profile, legalName: 'Écrasé' })).rejects.toBeInstanceOf(StaleProfileError);
  expect((await readCompanyProfile(db, owner, companyId)).profile.legalName).toBe('Alpha 2');
  expect(await db.auditEvent.count({ where: { companyId, action: 'company.profile_updated' } })).toBe(1);
});
