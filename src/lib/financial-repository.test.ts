/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { PATCH, POST } from '../app/api/finance/offers/route';
import { POST as exportOffer } from '../app/api/finance/offers/export/route';
import { renderPriceSchedule } from './bpu-dqe';
import { unzip } from './bpu-dqe.test';
import { changeOfferStatus, changeTaxRule, createOffer, createTaxRule, exportSchedule, listFinance, readOffer, saveOfferVersion } from './financial-repository';
import { createTemplate, createTemplateSchema, deleteTemplate, listTemplates, MAX_TEMPLATES, readTemplate } from './financial-templates';
import { HttpError } from './tenant-route';
import { TenantForbiddenError } from './tenant-scope';

let directory: string, db: PrismaClient, a: string, b: string;
const status = (work: Promise<unknown>) => work.then(() => 200, error => error instanceof HttpError ? error.status : error instanceof TenantForbiddenError ? 403 : 500);
const lines = [{ id: 'l1', reference: 'P1', designation: 'Câblage', unit: 'ml', quantity: '12.5', unitPriceMinor: '35000', discountBasisPoints: 0 }];
const content = { title: 'Réseau', bidDraftId: null, lines, discountBasisPoints: 0, taxRuleIds: [] as string[], unitCosts: { l1: '21987' } };

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 't360-finance-'));
  const url = `file:${join(directory, 'test.db')}`;
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
  const roles = ['owner', 'approver', 'member', 'viewer'];
  for (const id of [...roles, 'stranger']) await db.user.create({ data: { id, email: `${id}@example.invalid` } });
  a = (await db.company.create({ data: { legalName: 'A', country: 'GN', profileJson: '{}', memberships: { create: roles.map(role => ({ userId: role, role })) } } })).id;
  b = (await db.company.create({ data: { legalName: 'B', country: 'GN', profileJson: '{}', memberships: { create: { userId: 'stranger', role: 'owner' } } } })).id;
}, 60000);
afterAll(async () => { await db.$disconnect(); await rm(directory, { recursive: true, force: true }); });

test('only a validated, active tax of the company can be used', async () => {
  const { id } = await createTaxRule(db, 'member', { companyId: a, label: 'Taxe test', rateBasisPoints: 1000 });
  const offer = (companyId: string, user: string) => status(createOffer(db, user, { ...content, companyId, currency: 'GNF', taxRuleIds: [id] }));
  expect(await offer(a, 'member')).toBe(422);
  expect(await status(changeTaxRule(db, 'member', { companyId: a, taxRuleId: id, action: 'validate' }))).toBe(403);
  await changeTaxRule(db, 'approver', { companyId: a, taxRuleId: id, action: 'validate' });
  expect((await db.taxRule.findUniqueOrThrow({ where: { id } })).validatedBy).toBe('approver');
  expect(await offer(a, 'member')).toBe(200);
  expect(await offer(b, 'stranger')).toBe(422);
  await changeTaxRule(db, 'owner', { companyId: a, taxRuleId: id, action: 'deactivate' });
  expect(await offer(a, 'member')).toBe(422);
});

test('versions are immutable, conflicts are refused and saving withdraws the validation', async () => {
  const { id } = await createOffer(db, 'member', { ...content, companyId: a, currency: 'GNF' });
  expect(await status(changeOfferStatus(db, 'member', { companyId: a, offerId: id, expectedVersion: 1, action: 'validate' }))).toBe(403);
  await changeOfferStatus(db, 'approver', { companyId: a, offerId: id, expectedVersion: 1, action: 'validate' });
  expect((await exportSchedule(db, 'owner', a, id, 'dqe')).validated).toBe(true);
  const next = { ...content, companyId: a, offerId: id, expectedVersion: 1, lines: [{ ...lines[0], quantity: '10' }] };
  const race = await Promise.all([saveOfferVersion(db, 'member', next), saveOfferVersion(db, 'owner', next)].map(status));
  expect(race.sort()).toEqual([200, 409]);
  expect((await exportSchedule(db, 'owner', a, id, 'dqe')).validated).toBe(false);
  // The approver read version 1; version 2 must not be validated in their name.
  expect(await status(changeOfferStatus(db, 'approver', { companyId: a, offerId: id, expectedVersion: 1, action: 'validate' }))).toBe(409);
  const rows = await db.financialOfferVersion.findMany({ where: { offerId: id }, orderBy: { version: 'asc' } });
  expect(rows.map(row => row.netMinor)).toEqual([BigInt(437500), BigInt(350000)]);
  expect((await readOffer(db, 'owner', a, id, 1)).lines[0].quantity).toBe('12.5');
});

test('viewers and other companies reach nothing', async () => {
  const { id } = await createOffer(db, 'owner', { ...content, companyId: a, currency: 'GNF' });
  for (const user of ['viewer', 'stranger']) {
    expect(await status(listFinance(db, user, a))).toBe(403);
    expect(await status(readOffer(db, user, a, id))).toBe(403);
    expect(await status(exportSchedule(db, user, a, id, 'bpu'))).toBe(403);
    expect(await status(createOffer(db, user, { ...content, companyId: a, currency: 'GNF' }))).toBe(403);
  }
  expect(await status(createOffer(db, 'approver', { ...content, companyId: a, currency: 'GNF' }))).toBe(403);
  expect(await status(readOffer(db, 'stranger', b, id))).toBe(404);
  expect(await status(saveOfferVersion(db, 'stranger', { ...content, companyId: b, offerId: id, expectedVersion: 1 }))).toBe(404);
});

test('costs and margins are stored apart and appear in no part of an exported file', async () => {
  const { id } = await createOffer(db, 'owner', { ...content, companyId: a, currency: 'GNF' });
  const row = await db.financialOfferVersion.findFirstOrThrow({ where: { offerId: id } });
  expect(row.internalJson).toContain('21987');
  expect(row.linesJson + row.taxesJson).not.toContain('21987');
  expect((await readOffer(db, 'approver', a, id)).unitCosts).toEqual({ l1: '21987' });
  const { costMinor, marginMinor } = JSON.parse(row.internalJson);
  expect([costMinor, marginMinor]).toEqual(['274838', '162662']);
  for (const kind of ['bpu', 'dqe'] as const) {
    const content = Object.entries(unzip(renderPriceSchedule(kind, await exportSchedule(db, 'owner', a, id, kind)))).flat().join('\n');
    for (const secret of ['21987', costMinor, marginMinor, 'unitCost', 'marge', 'Marge', 'Coût']) expect(content).not.toContain(secret);
    expect(content).toContain('35000');
  }
});

test('finance routes refuse a foreign origin before anything else', async () => {
  for (const handler of [POST, PATCH, exportOffer]) {
    const response = await handler(new NextRequest('https://example.invalid/api/finance/offers', { method: 'POST' }));
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
  }
});

test('an offer is frozen once its bid leaves the drafting stage', async () => {
  const observation = await db.tenderObservationVersion.create({ data: { identity: 'i', fingerprint: 'f', sourceId: 's', externalReference: 'r', provenance: 'demo', payloadJson: '{}', fetchedAt: new Date() } });
  const [bid, other] = await Promise.all(['Frozen', 'Other'].map(title => db.bidDraft.create({ data: { companyId: a, observationId: observation.id, title, createdBy: 'member' } })));
  const { id } = await createOffer(db, 'member', { ...content, companyId: a, currency: 'GNF', bidDraftId: bid.id });
  // The change raises the bid version: an approval read before it is refused by bid-review.ts.
  expect((await db.bidDraft.findUniqueOrThrow({ where: { id: bid.id } })).version).toBe(2);
  for (const stage of ['in_review', 'approved', 'archived']) {
    await db.bidDraft.update({ where: { id: bid.id }, data: { stage } });
    expect(await status(createOffer(db, 'member', { ...content, companyId: a, currency: 'GNF', bidDraftId: bid.id }))).toBe(409);
    for (const bidDraftId of [bid.id, null, other.id]) expect(await status(saveOfferVersion(db, 'member', { ...content, companyId: a, offerId: id, expectedVersion: 1, bidDraftId }))).toBe(409);
    expect(await status(changeOfferStatus(db, 'approver', { companyId: a, offerId: id, expectedVersion: 1, action: 'validate' }))).toBe(409);
  }
  expect((await db.financialOffer.findUniqueOrThrow({ where: { id } })).currentVersion).toBe(1);
  expect((await db.bidDraft.findUniqueOrThrow({ where: { id: other.id } })).version).toBe(1);
  await db.bidDraft.update({ where: { id: bid.id }, data: { stage: 'drafting' } });
  expect(await status(saveOfferVersion(db, 'member', { ...content, companyId: a, offerId: id, expectedVersion: 1, bidDraftId: bid.id }))).toBe(200);
  expect(await status(createOffer(db, 'member', { ...content, companyId: a, currency: 'GNF', bidDraftId: 'unknown' }))).toBe(404);
});

test('templates hold no price, belong to one company and are bounded', async () => {
  const line = { reference: 'P1', designation: 'Câblage', unit: 'ml' }, input = (changes = {}) => createTemplateSchema.parse({ companyId: a, kind: 'dqe', name: 'Réseau', lines: [{ ...line, quantity: '12.5' }], ...changes });
  for (const refused of [{ lines: [{ ...line, quantity: '1', unitPriceMinor: '35000' }] }, { lines: [{ ...line, quantity: '1', cost: '1' }] }, { lines: [line] }, { kind: 'bpu' }, { lines: [] }, { name: ' ' }]) expect(() => input(refused)).toThrow();
  const { id } = await createTemplate(db, 'member', input());
  expect((await readTemplate(db, 'owner', a, id)).lines).toEqual([{ ...line, quantity: '12.5' }]);
  expect((await Promise.all([1, 2].map(() => status(createTemplate(db, 'member', input({ name: 'Double' })))))).sort()).toEqual([200, 409]);
  expect(await status(createTemplate(db, 'member', input({ kind: 'bpu', lines: [line] })))).toBe(200);
  expect(await status(createTemplate(db, 'viewer', input({ name: 'X' })))).toBe(403);
  expect(await status(listTemplates(db, 'stranger', a))).toBe(403);
  expect((await listTemplates(db, 'stranger', b)).templates).toEqual([]);
  expect(await status(readTemplate(db, 'stranger', b, id))).toBe(404);
  expect(await status(deleteTemplate(db, 'stranger', { companyId: b, templateId: id }))).toBe(404);
  await deleteTemplate(db, 'member', { companyId: a, templateId: id });
  expect(await status(deleteTemplate(db, 'member', { companyId: a, templateId: id }))).toBe(404);
  expect(await db.auditEvent.count({ where: { entityId: id } })).toBe(2);
  await db.financialTemplate.createMany({ data: Array.from({ length: MAX_TEMPLATES }, (_, index) => ({ companyId: a, kind: 'bpu', name: `M${index}`, contentJson: '{"lines":[]}', createdBy: 'member' })) });
  expect(await status(createTemplate(db, 'member', input({ name: 'De trop' })))).toBe(409);
});
