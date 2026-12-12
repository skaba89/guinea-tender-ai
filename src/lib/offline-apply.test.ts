/// <reference types="bun-types" />
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createCompany, createNotice, createUser, openTestDatabase } from '../test-support/database';
import { applyOfflineEdit } from './offline-apply';
import type { SyncRequest } from './offline-queue';
import { HttpError } from './tenant-route';

let database: Awaited<ReturnType<typeof openTestDatabase>>;
let ids: { userId: string; companyId: string; draftId: string }, colleague: string, outsider: string;

beforeAll(async () => { database = await openTestDatabase(); }, 60000);
afterAll(() => database.close());
beforeEach(async () => {
  const [owner, member, other] = await Promise.all(['Proprietaire', 'Collegue', 'Etranger'].map(name => createUser(database.admin, name)));
  const company = await createCompany(database.admin, { [owner.id]: 'owner', [member.id]: 'member' });
  const notice = await createNotice(database.admin);
  const draft = await database.admin.bidDraft.create({ data: { companyId: company.id, observationId: notice.id, title: 'Offre', createdBy: owner.id } });
  ids = { userId: owner.id, companyId: company.id, draftId: draft.id };
  colleague = member.id;
  outsider = other.id;
});

const apply = (edit: Record<string, unknown>, userId = ids.userId) => applyOfflineEdit(database.db, userId, { ...ids, userId, ...edit } as SyncRequest);
const refusal = (work: Promise<unknown>) => work.then(() => null, error => error instanceof HttpError ? { status: error.status, ...error.extra } : error);
const section = (body: string, expectedVersion: number) => ({ kind: 'section', target: 'methodology', expectedVersion, fields: { body } });

test('a section replayed after a lost answer is saved once', async () => {
  expect(await apply(section('Méthode', 0))).toEqual({ version: 1 });
  expect(await apply(section('Méthode', 0))).toEqual({ version: 1 });
  expect(await database.admin.bidSectionVersion.count({ where: { companyId: ids.companyId } })).toBe(1);
});

test('a section changed by a colleague comes back with its text and is not overwritten', async () => {
  await apply(section('Commune', 0));
  await apply(section('Collègue', 1), colleague);
  expect(await refusal(apply(section('Moi', 1)))).toEqual({ status: 409, server: { version: 2, fields: { body: 'Collègue' } } });
  expect((await database.admin.bidSection.findFirstOrThrow({ where: { companyId: ids.companyId } })).body).toBe('Collègue');
});

test('two offline saves of the same version at once: one wins, the other is told', async () => {
  const results = await Promise.allSettled([apply(section('Moi', 0)), apply(section('Collègue', 0), colleague)]);
  expect(results.filter(result => result.status === 'fulfilled').length).toBe(1);
  expect(await database.admin.bidSectionVersion.count({ where: { companyId: ids.companyId } })).toBe(1);
});

test('tasks and comments created offline exist once, and a title conflict returns only the title', async () => {
  const task = { kind: 'new_task', target: randomUUID(), expectedVersion: 0, fields: { title: 'Appeler' } }, comment = { kind: 'new_comment', target: randomUUID(), expectedVersion: 0, fields: { body: 'Vu' } };
  for (const edit of [task, task, comment, comment]) await apply(edit);
  expect(await database.admin.bidTask.count({ where: { companyId: ids.companyId } })).toBe(1);
  expect(await database.admin.bidComment.count({ where: { companyId: ids.companyId } })).toBe(1);
  expect(await apply({ kind: 'task', target: task.target, expectedVersion: 1, fields: { status: 'done' } })).toEqual({ version: 2 });
  await apply({ kind: 'title', target: 'title', expectedVersion: 1, fields: { title: 'Un' } });
  expect(await refusal(apply({ kind: 'title', target: 'title', expectedVersion: 1, fields: { title: 'Deux' } }, colleague))).toEqual({ status: 409, server: { version: 2, fields: { title: 'Un' } } });
});

test('another account, another company and a bid under review are refused', async () => {
  expect(await refusal(applyOfflineEdit(database.db, colleague, { ...ids, ...section('x', 0) } as SyncRequest))).toEqual({ status: 403, code: 'other_user', userId: colleague });
  await expect(apply(section('x', 0), outsider)).rejects.toThrow('Forbidden');
  await database.admin.bidDraft.update({ where: { id: ids.draftId }, data: { stage: 'in_review' } });
  expect(await refusal(apply(section('x', 0)))).toEqual({ status: 422 });
  expect(await database.admin.bidSection.count({ where: { companyId: ids.companyId } })).toBe(0);
});
