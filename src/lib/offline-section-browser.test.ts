/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { forgetOfflineUser, memorySectionStore, rememberOfflineSection } from './offline-section-browser';

const scope = { companyId: 'co-1', userId: 'user-1' };
const edit = {
  companyId: 'co-1',
  userId: 'user-1',
  draftId: 'draft-1',
  sectionId: 'methodology',
  body: 'Brouillon local.',
  baseUpdatedAt: '2026-12-11T20:00:00.000Z',
  sensitive: false as const,
};

test('local section memory is isolated by user and drops administrative documents', async () => {
  const store = memorySectionStore();
  await rememberOfflineSection(edit, scope, store);
  await rememberOfflineSection({ ...edit, userId: 'user-2', companyId: 'co-2' }, { companyId: 'co-2', userId: 'user-2' }, store);
  expect(store.values.size).toBe(2);
  await forgetOfflineUser('user-1', store);
  expect([...store.values.keys()].every(key => key.startsWith('user-2'))).toBe(true);
  await expect(rememberOfflineSection({ ...edit, sectionId: 'vault' }, scope, store)).rejects.toThrow('Administrative documents');
});
