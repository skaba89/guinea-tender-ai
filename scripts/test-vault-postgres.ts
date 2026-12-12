// Runs the vault against PostgreSQL as the restricted web role, then rotates the keys
// with the administration role. Same disposable database as test-rls-runtime.ts.
// Leaves its data in place so that the backup and restore exercise has something to check.
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { createCompanyForUser } from '../src/lib/company-repository';
import { readVaultConfig } from '../src/lib/vault-keyring';
import { depositDocument, listDocuments, openVaultDocument, replaceDocument } from '../src/lib/vault-repository';
import { assertSeesEveryRow, purgeVault, rotateVault, verifyVault } from './vault-maintenance';

const url = (name: string) => { const value = process.env[name]; if (!value) throw Error(`${name} required`); return value; };
if (process.env.RLS_TEST_DISPOSABLE_DATABASE !== 'true') throw Error('Refusing to run: set RLS_TEST_DISPOSABLE_DATABASE=true on a throwaway database');
const config = readVaultConfig();
if (!config) throw Error('VAULT_STORAGE_ROOT, VAULT_KEYS and VAULT_CURRENT_KEY required');
const admin = new PrismaClient({ datasourceUrl: url('ADMIN_DATABASE_URL') }), app = new PrismaClient({ datasourceUrl: url('DATABASE_URL') });
let passed = 0;
function check(label: string, ok: boolean) { if (!ok) throw Error(`FAILED: ${label}`); passed += 1; console.log(`ok   ${label}`); }
const fails = (work: Promise<unknown>) => work.then(() => false, () => true);
const pdf = (text: string) => ({ name: 'piece.pdf', bytes: Buffer.from(`%PDF-1.4\n% synthetic ${text}\n%%EOF\n`) });

try {
  const stamp = Date.now(), users = await Promise.all(['a', 'b'].map(name => app.user.create({ data: { email: `vault-${name}-${stamp}@example.invalid` } })));
  const profile = { country: 'GN', sectors: ['IT'], skills: [], operatingCountries: ['GN'], references: [] };
  const [a, b] = await Promise.all(users.map((user, index) => createCompanyForUser(app, user.id, { ...profile, legalName: `Synthetic ${index}` })));
  const [alice, bob] = users.map(user => user.id);
  const deposit = (companyId: string) => ({ companyId, kind: 'nif' as const, label: 'NIF', reference: null, reusable: true, issuedOn: '2026-01-01', expiresOn: null });
  const { id } = await depositDocument(app, config, alice, deposit(a.id), pdf('one'));
  const other = await depositDocument(app, config, bob, deposit(b.id), pdf('other'));
  const replace = (text: string) => replaceDocument(app, config, alice, { companyId: a.id, documentId: id, expectedVersion: 1, issuedOn: null, expiresOn: null }, pdf(text));
  const race = await Promise.allSettled([replace('two'), replace('two-bis'), replace('two-ter')]);
  check('three simultaneous replacements: exactly one is kept', race.filter(result => result.status === 'fulfilled').length === 1);
  check('the list holds only the company’s documents', (await listDocuments(app, alice, a.id, false)).documents.map(row => row.id).join() === id);
  check('a member of another company is refused', await fails(openVaultDocument(app, config, bob, a.id, id)));
  check('a foreign document cannot be opened from one’s own company', await fails(openVaultDocument(app, config, bob, b.id, id)));
  check('a member opens their document', (await openVaultDocument(app, config, alice, a.id, id, 1)).bytes.includes('synthetic one'));
  check('outside a scope the web role sees no version', await app.vaultDocumentVersion.count() === 0);
  check('the web role cannot rotate keys', await fails(app.vaultDocumentVersion.updateMany({ data: { keyId: 'x' } })));
  check('maintenance refuses a restricted role', await fails(assertSeesEveryRow(app, url('DATABASE_URL'))));
  await assertSeesEveryRow(admin, url('ADMIN_DATABASE_URL'));

  const total = await admin.vaultDocumentVersion.count({ where: { companyId: { in: [a.id, b.id] } } });
  const next = { ...config, currentKeyId: `test${stamp}`, keys: new Map([...config.keys, [`test${stamp}`, randomBytes(32)]]) };
  check('an interrupted rotation leaves every file readable', (await rotateVault(admin, next, 1)).done === 1 && (await verifyVault(admin, next)).failed.length === 0);
  const rest = await rotateVault(admin, next);
  check(`rotation resumes and completes (${total} versions)`, rest.failed.length === 0 && await admin.vaultDocumentVersion.count({ where: { companyId: { in: [a.id, b.id] }, keyId: next.currentKeyId } }) === total);
  check('documents still open after rotation', (await openVaultDocument(app, next, bob, b.id, other.id)).bytes.includes('synthetic other'));
  // Back to the configured key, so that the data left behind opens with the operator's keyring.
  await rotateVault(admin, { ...next, currentKeyId: config.currentKeyId });
  check('the configured keyring opens everything', (await verifyVault(admin, config)).failed.length === 0);
  // Each version now has two recent copies, one of them without a row: both stay for an hour.
  const purge = await purgeVault(admin, config);
  check('purge keeps recent files, and every version still opens', purge.skipped >= total * 2 && (await verifyVault(admin, config)).failed.length === 0);
  console.log(`${passed} checks passed`);
} finally { await Promise.all([admin.$disconnect(), app.$disconnect()]); }
