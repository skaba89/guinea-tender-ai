/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { mergeEdit, resolveConflict, settleConflict, settleSaved, syncSchema, toRequest, type Edit, type QueueEntry } from './offline-queue';

const scope = { userId: 'U', companyId: 'C', draftId: 'D' };
const section = (body: string, base = 'origine', baseVersion = 3): Edit => ({ ...scope, kind: 'section', target: 'methodology', fields: { body }, base: { body: base }, baseVersion });
const sentOnce = (entry: QueueEntry): QueueEntry => ({ ...entry, sent: entry.fields });

test('successive edits of one section stay one request based on the first version', () => {
  const first = mergeEdit(null, section('un'), 1);
  const second = mergeEdit(first, section('deux', 'autre', 9), 2);
  expect(second).toMatchObject({ seq: 1, revision: 2, baseVersion: 3, fields: { body: 'deux' }, base: { body: 'origine' } });
  expect(toRequest(second).expectedVersion).toBe(3);
});

test('an edit of another user or company never joins an entry', () => {
  const entry = mergeEdit(null, section('un'), 1);
  expect(() => mergeEdit(entry, { ...section('deux'), companyId: 'autre' }, 2)).toThrow('scope');
  expect(() => mergeEdit(entry, { ...section('deux'), userId: 'autre' }, 2)).toThrow('scope');
});

test('administrative files and financial data are refused', () => {
  for (const target of ['rccm', 'nif', 'attestation_fiscale', 'attestation_sociale', 'vault', 'financial', 'margin', 'costs']) expect(() => mergeEdit(null, { ...section('x'), target }, 1)).toThrow();
  expect(syncSchema.safeParse({ kind: 'section', ...scope, target: 'methodology', expectedVersion: 1, fields: { body: 'x', marginMinor: '5' } }).success).toBe(false);
});

test('text typed while a request is in flight is kept and based on the saved version', () => {
  const sent = sentOnce(mergeEdit(null, section('un'), 1));
  expect(settleSaved(sent, sent.revision, { version: 4 })).toBeNull();
  const typed = mergeEdit(sent, section('deux'), 2);
  expect(settleSaved(typed, sent.revision, { version: 4 })).toMatchObject({ baseVersion: 4, base: { body: 'un' }, fields: { body: 'deux' }, state: 'pending' });
});

test('a lost answer is recognised and is not shown as a conflict', () => {
  const sent = sentOnce(mergeEdit(null, section('un'), 1));
  expect(settleConflict(sent, { version: 4, fields: { body: 'un' } })).toBeNull();
  const typed = mergeEdit(sent, section('deux'), 2);
  expect(settleConflict(typed, { version: 4, fields: { body: 'un' } })).toMatchObject({ state: 'pending', baseVersion: 4 });
});

test('a change elsewhere on the same object is retried, a change of the same value is a conflict', () => {
  const title = mergeEdit(null, { ...scope, kind: 'title', target: 'title', fields: { title: 'Nouveau' }, base: { title: 'Ancien' }, baseVersion: 2 }, 1);
  expect(settleConflict(title, { version: 5, fields: { title: 'Ancien' } })).toMatchObject({ state: 'pending', baseVersion: 5 });
  expect(settleConflict(title, { version: 5, fields: { title: 'Celui d’un autre' } })).toMatchObject({ state: 'conflict', server: { version: 5 } });
});

test('a conflict ends only by an explicit choice', () => {
  const conflict = settleConflict(mergeEdit(null, section('le mien'), 1), { version: 7, fields: { body: 'le sien' } })!;
  expect(() => mergeEdit(conflict, section('encore'), 2)).toThrow('conflit');
  expect(resolveConflict(conflict, { choice: 'server' })).toBeNull();
  expect(resolveConflict(conflict, { choice: 'mine' })).toMatchObject({ state: 'pending', baseVersion: 7, fields: { body: 'le mien' } });
  expect(resolveConflict(conflict, { choice: 'merged', fields: { body: 'les deux' } })).toMatchObject({ baseVersion: 7, fields: { body: 'les deux' } });
  expect(() => resolveConflict(mergeEdit(null, section('x'), 1), { choice: 'mine' })).toThrow();
});

test('a section created by someone else meanwhile is a conflict, not an overwrite', () => {
  const entry = mergeEdit(null, section('le mien', '', 0), 1);
  expect(settleConflict(entry, { version: 1, fields: { body: 'le sien' } })).toMatchObject({ state: 'conflict' });
  expect(settleConflict(entry, null)).toMatchObject({ state: 'conflict', server: null });
});

test('an edited new task is created once then updated', () => {
  const target = crypto.randomUUID();
  const created = sentOnce(mergeEdit(null, { ...scope, kind: 'new_task', target, fields: { title: 'A', parentId: null }, base: {}, baseVersion: 0 }, 1));
  const edited = mergeEdit(created, { ...scope, kind: 'new_task', target, fields: { title: 'B' }, base: {}, baseVersion: 0 }, 2);
  expect(toRequest(settleSaved(edited, created.revision, { version: 1 })!)).toMatchObject({ kind: 'task', target, expectedVersion: 1, fields: { title: 'B' } });
});
