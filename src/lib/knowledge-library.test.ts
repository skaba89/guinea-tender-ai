/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approveKnowledge, createKnowledge, deleteKnowledge, editKnowledge, KnowledgeError, listKnowledge, withdrawKnowledge, type KnowledgeInput } from './knowledge-library';
import { withCompanyScope, type TenantTx } from './tenant-scope';

let dir: string, db: PrismaClient, own: string, other: string, alice: string, bob: string, proof: string, foreignProof: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tender360-knowledge-'));
  const url = 'file:' + join(dir, 'test.db');
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
  own = (await db.company.create({ data: { legalName: 'A', country: 'GN', profileJson: '{}' } })).id;
  other = (await db.company.create({ data: { legalName: 'B', country: 'GN', profileJson: '{}' } })).id;
  alice = (await db.user.create({ data: { email: 'alice@example.invalid', name: 'Alice' } })).id;
  bob = (await db.user.create({ data: { email: 'bob@example.invalid', name: 'Bob' } })).id;
  const document = (companyId: string, label: string) => db.vaultDocument.create({ data: { companyId, kind: 'reference', label, createdBy: alice } });
  proof = (await document(own, 'PV de réception')).id;
  foreignProof = (await document(other, 'PV de B')).id;
}, 60_000);
afterAll(async () => { await db.$disconnect(); await rm(dir, { recursive: true, force: true }); });

const base: KnowledgeInput = { title: 'Pont de démonstration', text: 'Construction d’un pont livré en 2019.', kind: 'reference', evidenceDocumentId: null };
const run = <T>(work: (tx: TenantTx) => Promise<T>) => withCompanyScope(db, own, work);
const as = (userId: string, companyId = own) => ({ companyId, userId });
async function code(work: Promise<unknown>) {
  try { await work; return 'accepted'; } catch (error) { return error instanceof KnowledgeError ? error.code : String(error); }
}

test('the author cannot approve, and an edit cancels the approval and changes the author', async () => {
  const created = await run(tx => createKnowledge(tx, as(alice), { ...base, evidenceDocumentId: proof }));
  expect(created.approved).toBe(false);
  expect(await code(run(tx => approveKnowledge(tx, as(alice), created.id, created.updatedAt.toISOString(), true)))).toBe('same_person');
  const approved = await run(tx => approveKnowledge(tx, as(bob), created.id, created.updatedAt.toISOString(), false));
  expect(approved).toMatchObject({ approved: true, approvedBy: bob });
  // Bob edits the text he approved: he is now the author and cannot approve his own words.
  const edited = await run(tx => editKnowledge(tx, as(bob), created.id, approved.updatedAt.toISOString(), { ...base, text: 'Construction d’un pont livré en 2021.' }));
  expect(edited).toMatchObject({ approved: false, approvedBy: null, approvedAt: null, createdBy: bob });
  expect(await code(run(tx => approveKnowledge(tx, as(bob), created.id, edited.updatedAt.toISOString(), true)))).toBe('same_person');
  const actions = (await db.auditEvent.findMany({ where: { entityId: created.id }, orderBy: { createdAt: 'asc' } })).map(event => event.action);
  expect(actions).toEqual(['knowledge.created', 'knowledge.approved', 'knowledge.edited']);
});

test('a text changed since it was read is neither approved nor overwritten', async () => {
  const created = await run(tx => createKnowledge(tx, as(alice), base));
  const seen = created.updatedAt.toISOString();
  await new Promise(resolve => setTimeout(resolve, 5));
  await run(tx => editKnowledge(tx, as(alice), created.id, seen, { ...base, text: 'Un texte différent, jamais relu.' }));
  expect(await code(run(tx => approveKnowledge(tx, as(bob), created.id, seen, true)))).toBe('conflict');
  expect(await code(run(tx => editKnowledge(tx, as(bob), created.id, seen, base)))).toBe('conflict');
  expect(await code(run(tx => deleteKnowledge(tx, as(bob), created.id, seen)))).toBe('conflict');
});

test('approval without a document is explicit and an unknown author is never approved', async () => {
  const created = await run(tx => createKnowledge(tx, as(alice), base));
  expect(await code(run(tx => approveKnowledge(tx, as(bob), created.id, created.updatedAt.toISOString(), false)))).toBe('evidence_missing');
  expect(await code(run(tx => approveKnowledge(tx, as(bob), created.id, created.updatedAt.toISOString(), true)))).toBe('accepted');
  const old = await db.knowledgeContent.create({ data: { companyId: own, title: 'Ancien', text: 'Contenu sans auteur.' } });
  expect(await code(run(tx => approveKnowledge(tx, as(bob), old.id, old.updatedAt.toISOString(), true)))).toBe('same_person');
});

test('an approved text is withdrawn before it can be deleted', async () => {
  const created = await run(tx => createKnowledge(tx, as(alice), base));
  const approved = await run(tx => approveKnowledge(tx, as(bob), created.id, created.updatedAt.toISOString(), true));
  expect(await code(run(tx => deleteKnowledge(tx, as(alice), created.id, approved.updatedAt.toISOString())))).toBe('approved');
  const withdrawn = await run(tx => withdrawKnowledge(tx, as(bob), created.id, approved.updatedAt.toISOString()));
  expect(await code(run(tx => deleteKnowledge(tx, as(alice), created.id, withdrawn.updatedAt.toISOString())))).toBe('accepted');
});

test('another company is out of reach, evidence included', async () => {
  expect(await code(run(tx => createKnowledge(tx, as(alice), { ...base, evidenceDocumentId: foreignProof })))).toBe('evidence_not_found');
  const created = await run(tx => createKnowledge(tx, as(alice), { ...base, evidenceDocumentId: proof }));
  expect(await code(withCompanyScope(db, other, tx => approveKnowledge(tx, as(bob, other), created.id, created.updatedAt.toISOString(), true)))).toBe('not_found');
  expect((await withCompanyScope(db, other, tx => listKnowledge(tx, other, true))).contents).toEqual([]);
  const hidden = await run(tx => listKnowledge(tx, own, false));
  expect(hidden.documents).toEqual([]);
  expect(hidden.contents.find(item => item.id === created.id)).toMatchObject({ evidenceDocumentId: proof, evidenceLabel: null, author: 'Alice' });
});
