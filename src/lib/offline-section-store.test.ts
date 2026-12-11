/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyOfflineSection } from './offline-section-store';

const scope = { companyId: 'co-1', userId: 'user-1' };
const edit = {
  companyId: 'co-1',
  userId: 'user-1',
  draftId: 'draft-1',
  sectionId: 'methodology',
  body: 'Première rédaction hors ligne.',
  baseUpdatedAt: '2026-12-11T20:00:00.000Z',
  sensitive: false as const,
};

test('a section sync conflicts on a stale version and isolates companies', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tender360-offline-'));
  try {
    const created = await applyOfflineSection(root, edit, scope, 0);
    expect(created.conflict).toBe(false);
    if (created.conflict) return;
    expect(created.section.version).toBe(1);
    expect(created.submissionAuthorized).toBe(false);
    const stale = await applyOfflineSection(root, { ...edit, body: 'Écrasement.' }, scope, 0);
    expect(stale.conflict).toBe(true);
    const next = await applyOfflineSection(root, { ...edit, body: 'Suite acceptée.' }, scope, 1);
    expect(next.conflict).toBe(false);
    await expect(applyOfflineSection(root, { ...edit, companyId: 'co-2' }, { companyId: 'co-2', userId: 'user-1' }, 0)).resolves.toMatchObject({ conflict: false });
    await expect(applyOfflineSection(root, { ...edit, sectionId: 'NIF' }, scope, 0)).rejects.toThrow('Administrative documents');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
