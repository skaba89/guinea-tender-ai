/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { packageOfficeParts } from './office-package';
import { HttpError } from './tenant-route';
import { TenantForbiddenError } from './tenant-scope';
import type { VaultConfig } from './vault-keyring';
import { assessVault, depositDocument, listDocuments, openVaultDocument, replaceDocument, updateDocument } from './vault-repository';

const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\ntrailer\n%%EOF\n`);
let directory: string, db: PrismaClient, config: VaultConfig, a: string, b: string;
const oldKey = randomBytes(32);
const meta = (companyId: string) => ({ companyId, kind: 'nif' as const, label: 'NIF', reference: null, reusable: true, issuedOn: '2026-01-01', expiresOn: null });
const files = async () => (await readdir(config.root, { recursive: true })).filter(name => /\.(enc|tmp)$/.test(name));
const status = (work: Promise<unknown>) => work.then(() => 200, error => error instanceof HttpError ? error.status : error instanceof TenantForbiddenError ? 403 : 500);

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 't360-vault-'));
  const url = `file:${join(directory, 'test.db')}`;
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
  config = { root: join(directory, 'vault'), currentKeyId: 'old', keys: new Map([['old', oldKey]]) };
  for (const name of ['owner', 'viewer', 'approver', 'stranger']) await db.user.create({ data: { id: name, email: `${name}@example.invalid` } });
  a = (await db.company.create({ data: { legalName: 'A', country: 'GN', profileJson: '{}', memberships: { create: [{ userId: 'owner', role: 'owner' }, { userId: 'viewer', role: 'viewer' }, { userId: 'approver', role: 'approver' }] } } })).id;
  b = (await db.company.create({ data: { legalName: 'B', country: 'GN', profileJson: '{}', memberships: { create: { userId: 'stranger', role: 'owner' } } } })).id;
}, 60000);
afterAll(async () => { await db.$disconnect(); await rm(directory, { recursive: true, force: true }); });

test('deposit, versions, dates and downloads, each recorded', async () => {
  const { id } = await depositDocument(db, config, 'owner', meta(a), { name: 'nif.pdf', bytes: pdf('one') });
  await replaceDocument(db, config, 'owner', { companyId: a, documentId: id, expectedVersion: 1, issuedOn: '2026-02-01', expiresOn: '2026-03-01' }, { name: 'nif v2.pdf', bytes: pdf('two') });
  expect(await status(replaceDocument(db, config, 'owner', { companyId: a, documentId: id, expectedVersion: 1, issuedOn: null, expiresOn: null }, { name: 'late.pdf', bytes: pdf('late') }))).toBe(409);
  expect((await files()).length).toBe(2);
  const { documents, canWrite } = await listDocuments(db, 'owner', a, false);
  expect(canWrite).toBe(true);
  expect(documents[0].versions.map(v => v.version)).toEqual([2, 1]);
  expect(documents[0].validity.status).toBe('expired');
  expect((await openVaultDocument(db, config, 'owner', a, id)).bytes).toEqual(pdf('two'));
  expect((await openVaultDocument(db, config, 'owner', a, id, 1)).bytes).toEqual(pdf('one'));
  const actions = (await db.auditEvent.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } })).map(e => e.action);
  expect(actions).toEqual(['vault.deposited', 'vault.replaced', 'vault.downloaded', 'vault.downloaded']);
  for (const name of await files()) expect((await readFile(join(config.root, name))).includes('%PDF')).toBe(false);
});

test('roles and companies: refusals leave no file and no row', async () => {
  const { id } = await depositDocument(db, config, 'owner', meta(a), { name: 'nif.pdf', bytes: pdf('x') });
  const before = (await files()).length, rows = await db.vaultDocument.count();
  for (const user of ['viewer', 'stranger']) {
    expect(await status(listDocuments(db, user, a, false))).toBe(403);
    expect(await status(openVaultDocument(db, config, user, a, id))).toBe(403);
    expect(await status(assessVault(db, user, a, ['nif']))).toBe(403);
  }
  for (const user of ['viewer', 'stranger', 'approver']) expect(await status(depositDocument(db, config, user, meta(a), { name: 'n.pdf', bytes: pdf('y') }))).toBe(403);
  // A member of B names a document of A under their own company.
  expect(await status(openVaultDocument(db, config, 'stranger', b, id))).toBe(404);
  expect(await status(replaceDocument(db, config, 'stranger', { companyId: b, documentId: id, expectedVersion: 1, issuedOn: null, expiresOn: null }, { name: 'n.pdf', bytes: pdf('y') }))).toBe(404);
  expect((await listDocuments(db, 'approver', a, false)).canWrite).toBe(false);
  expect((await files()).length).toBe(before);
  expect(await db.vaultDocument.count()).toBe(rows);
});

test('content decides the type, not the name', async () => {
  const deposit = (name: string, bytes: Buffer) => status(depositDocument(db, config, 'owner', meta(a), { name, bytes }));
  const office = (extra: Record<string, string>) => packageOfficeParts({ '[Content_Types].xml': '<x/>', ...extra });
  expect(await deposit('page.pdf', Buffer.from('<html><script>1</script></html>'))).toBe(415);
  expect(await deposit('setup.exe', pdf('renamed'))).toBe(415);
  expect(await deposit('cut.pdf', Buffer.from('%PDF-1.4 truncated'))).toBe(415);
  expect(await deposit('macro.docx', office({ 'word/document.xml': '<x/>', 'word/vbaProject.bin': 'x' }))).toBe(415);
  expect(await deposit('archive.docx', office({ 'other.xml': '<x/>' }))).toBe(415);
  expect(await deposit('empty.pdf', Buffer.alloc(0))).toBe(400);
  expect(await deposit('big.pdf', Buffer.concat([pdf('big'), Buffer.alloc(10 * 1024 * 1024)]))).toBe(413);
  expect(await deposit('../../cv.docx', office({ 'word/document.xml': '<x/>' }))).toBe(200);
  expect(await db.vaultDocumentVersion.count({ where: { fileName: 'cv.docx' } })).toBe(1);
});

test('an altered file and a wrong key are refused and recorded', async () => {
  const { id } = await depositDocument(db, config, 'owner', meta(a), { name: 'nif.pdf', bytes: pdf('integrity') });
  const row = await db.vaultDocumentVersion.findFirstOrThrow({ where: { documentId: id } }), path = join(config.root, row.storageKey);
  expect(await status(openVaultDocument(db, { ...config, keys: new Map([['old', randomBytes(32)]]) }, 'owner', a, id))).toBe(503);
  const original = await readFile(path), altered = Buffer.from(original);
  altered[40] ^= 1;
  await writeFile(path, altered);
  expect(await status(openVaultDocument(db, config, 'owner', a, id))).toBe(503);
  await writeFile(path, original);
  expect(await status(openVaultDocument(db, config, 'owner', a, id))).toBe(200);
  expect(await db.auditEvent.count({ where: { entityId: id, action: 'vault.open_failed' } })).toBe(2);
});

test('a failed commit removes the file it had written', async () => {
  const before = (await files()).length;
  const broken = new Proxy(db, { get: (target, name) => name !== '$transaction' ? Reflect.get(target, name) : (work: (tx: unknown) => unknown, options: object) =>
    target.$transaction(tx => Promise.resolve(work(tx)).then(result => { if ((result as { version?: number })?.version) throw Error('connection lost'); return result; }), options) });
  expect(await status(depositDocument(broken, config, 'owner', meta(a), { name: 'nif.pdf', bytes: pdf('lost') }))).toBe(500);
  expect((await files()).length).toBe(before);
});

test('an archived document is read-only, leaves the list and the assessment, and can come back', async () => {
  const { id } = await depositDocument(db, config, 'owner', { ...meta(a), kind: 'rccm' }, { name: 'rccm.pdf', bytes: pdf('rccm') });
  const find = async (archived: boolean) => (await listDocuments(db, 'owner', a, archived)).documents.find(d => d.id === id);
  const expectedUpdatedAt = (await find(false))!.updatedAt.toISOString();
  await updateDocument(db, 'owner', { action: 'archive', companyId: a, documentId: id, expectedUpdatedAt });
  expect(await find(false)).toBeUndefined();
  expect((await assessVault(db, 'owner', a, ['rccm'])).requirements[0].status).toBe('missing');
  expect(await status(replaceDocument(db, config, 'owner', { companyId: a, documentId: id, expectedVersion: 1, issuedOn: null, expiresOn: null }, { name: 'r.pdf', bytes: pdf('r') }))).toBe(409);
  expect(await status(updateDocument(db, 'owner', { action: 'archive', companyId: a, documentId: id, expectedUpdatedAt }))).toBe(409);
  expect(await status(openVaultDocument(db, config, 'owner', a, id))).toBe(200);
  await updateDocument(db, 'owner', { action: 'unarchive', companyId: a, documentId: id, expectedUpdatedAt: (await find(true))!.updatedAt.toISOString() });
  expect(await find(false)).toBeDefined();
});
