/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { purgeVault, rotateVault, verifyVault } from '../../scripts/vault-maintenance';
import { vaultStorageKey } from './vault-file-storage';
import type { VaultConfig } from './vault-keyring';
import { depositDocument } from './vault-repository';

const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\ntrailer\n%%EOF\n`);
let directory: string, db: PrismaClient, config: VaultConfig, a: string;
const oldKey = randomBytes(32), newKey = randomBytes(32);
const meta = (companyId: string) => ({ companyId, kind: 'nif' as const, label: 'NIF', reference: null, reusable: true, issuedOn: '2026-01-01', expiresOn: null });
const files = async () => (await readdir(config.root, { recursive: true })).filter(name => /\.(enc|tmp)$/.test(name));

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 't360-vault-ops-'));
  const url = `file:${join(directory, 'test.db')}`;
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
  config = { root: join(directory, 'vault'), currentKeyId: 'old', keys: new Map([['old', oldKey]]) };
  await db.user.create({ data: { id: 'owner', email: 'owner@example.invalid' } });
  a = (await db.company.create({ data: { legalName: 'A', country: 'GN', profileJson: '{}', memberships: { create: { userId: 'owner', role: 'owner' } } } })).id;
  for (const text of ['one', 'two', 'three', 'four']) await depositDocument(db, config, 'owner', meta(a), { name: 'nif.pdf', bytes: pdf(text) });
}, 60000);
afterAll(async () => { await db.$disconnect(); await rm(directory, { recursive: true, force: true }); });

test('an altered file is reported, and nothing is purged while one version does not open', async () => {
  const row = await db.vaultDocumentVersion.findFirstOrThrow(), path = join(config.root, row.storageKey), original = await readFile(path);
  const altered = Buffer.from(original);
  altered[40] ^= 1;
  await writeFile(path, altered);
  expect((await verifyVault(db, config)).failed).toEqual([row.id]);
  expect((await verifyVault(db, { ...config, keys: new Map([['old', newKey]]) })).done).toBe(0);
  await expect(purgeVault(db, config, 0)).rejects.toThrow('Purge refused');
  await writeFile(path, original);
  expect((await verifyVault(db, config)).failed).toEqual([]);
});

test('rotation resumes after an interruption and purge only removes what nobody references', async () => {
  const total = await db.vaultDocumentVersion.count();
  const rotated: VaultConfig = { ...config, currentKeyId: 'new', keys: new Map([['old', oldKey], ['new', newKey]]) };
  expect(await rotateVault(db, rotated, 2)).toEqual({ done: 2, skipped: total - 2, failed: [] });
  // Crash between writing the new copy and moving the row: rewind one row, its new copy stays.
  const moved = await db.vaultDocumentVersion.findFirstOrThrow({ where: { keyId: 'new' } });
  await db.vaultDocumentVersion.update({ where: { id: moved.id }, data: { keyId: 'old', storageKey: vaultStorageKey(a, `${moved.id}.old`) } });
  expect(await rotateVault(db, rotated)).toEqual({ done: total - 1, skipped: 0, failed: [] });
  expect(await db.vaultDocumentVersion.count({ where: { keyId: 'old' } })).toBe(0);
  expect((await verifyVault(db, rotated)).done).toBe(total);
  expect((await files()).length).toBe(total * 2);

  expect((await purgeVault(db, rotated)).done).toBe(0);
  for (const name of await files()) await utimes(join(config.root, name), new Date(0), new Date(0));
  expect((await purgeVault(db, rotated)).done).toBe(total);
  // The retired key is no longer needed.
  expect((await verifyVault(db, { ...rotated, keys: new Map([['new', newKey]]) })).done).toBe(total);
});
