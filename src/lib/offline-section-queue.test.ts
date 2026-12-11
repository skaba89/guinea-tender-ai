/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { queueOfflineSection, resolveOfflineSectionConflict } from './offline-section-queue';

const scope = { companyId: 'co-1', userId: 'user-1' };
const base = {
  companyId: 'co-1',
  userId: 'user-1',
  draftId: 'draft-1',
  sectionId: 'methodology',
  body: 'Méthode citée par la bibliothèque approuvée.',
  baseUpdatedAt: '2026-12-11T20:00:00.000Z',
  sensitive: false as const,
};

test('queues a draft section and replaces the same base version', () => {
  const first = queueOfflineSection([], base, scope);
  const second = queueOfflineSection(first, { ...base, body: 'Méthode révisée hors ligne.' }, scope);
  expect(second).toHaveLength(1);
  expect(second[0].body).toContain('révisée');
});

test('refuses another company, a conflicting base, and administrative documents', () => {
  const queued = queueOfflineSection([], base, scope);
  expect(() => queueOfflineSection(queued, base, { companyId: 'co-2', userId: 'user-1' })).toThrow('Invalid queue scope');
  expect(() => queueOfflineSection(queued, { ...base, baseUpdatedAt: '2026-12-11T21:00:00.000Z' }, scope)).toThrow('Conflicting base version');
  expect(() => queueOfflineSection([], { ...base, sectionId: 'RCCM' }, scope)).toThrow('Administrative documents');
  expect(() => queueOfflineSection([], { ...base, sensitive: true }, scope)).toThrow();
});

test('a conflict is resolved only by an explicit choice and never authorizes submission', () => {
  const server = { ...base, body: 'Version du serveur.', baseUpdatedAt: '2026-12-11T21:00:00.000Z' };
  const kept = resolveOfflineSectionConflict(base, server, 'keep_server');
  expect(kept.body).toBe('Version du serveur.');
  expect(kept.resolution).toBe('keep_server');
  expect(kept.submissionAuthorized).toBe(false);
  expect(() => resolveOfflineSectionConflict(base, { ...server, draftId: 'draft-2' }, 'keep_local')).toThrow('same section');
});
