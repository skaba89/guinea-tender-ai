/// <reference types="bun-types" />
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { createCompany, openTestDatabase } from '../test-support/database';
import { createAccount } from './account-provisioning';
import { verifyCredential } from './credential-repository';
import { reserveLogin } from './login-attempts';
import { changePassword } from './password-change';
import { createAuthenticatedSession, resolveSession } from './session-repository';
import { totpCode } from './totp';

const key = randomBytes(32), rateKey = randomBytes(32);
const currentPassword = 'Ancien mot de passe 2026', newPassword = 'Nouveau mot de passe 2027';
let database: Awaited<ReturnType<typeof openTestDatabase>>;
let person: { userId: string; email: string; totpSecret: Buffer; companies: string[] };
let here: { userId: string; sessionId: string }, tokens: { here: string; elsewhere: string };

beforeAll(async () => { database = await openTestDatabase(); }, 60000);
afterAll(async () => { await database.close(); });
beforeEach(async () => {
  const { admin, db } = database, email = `compte-${randomBytes(6).toString('hex')}@example.invalid`;
  const account = await admin.$transaction(tx => createAccount(tx, { email, name: 'Personne Test', password: currentPassword, mfaKey: key }));
  const companies = [await createCompany(admin, { [account.userId]: 'viewer' }), await createCompany(admin, { [account.userId]: 'owner' })];
  person = { ...account, email, companies: companies.map(company => company.id) };
  tokens = { here: (await createAuthenticatedSession(db, account.userId)).token, elsewhere: (await createAuthenticatedSession(db, account.userId)).token };
  here = (await resolveSession(db, tokens.here))!;
});

const code = (offset = 0) => totpCode(person.totpSecret, Math.floor(Date.now() / 30000) + offset);
const change = (input: Partial<{ currentPassword: string; newPassword: string; code: string }> = {}) =>
  changePassword(database.db, here, { currentPassword, newPassword, code: code(), ...input }, key, email => reserveLogin(database.db, email, null, rateKey));
const audits = () => database.admin.auditEvent.findMany({ where: { entityId: person.userId, action: 'account.password_changed' } });
async function expectNothingChanged() {
  expect(await verifyCredential(database.db, person.userId, currentPassword)).toBe(true);
  expect(await resolveSession(database.db, tokens.elsewhere)).not.toBeNull();
  expect(await audits()).toHaveLength(0);
}

test('the password is replaced, the other sessions close, and every company keeps a trace without secret', async () => {
  const stranger = await createAccountWithSession(), used = code();
  expect(await change({ code: used })).toEqual({ sessionsRevoked: 1 });
  expect(await verifyCredential(database.db, person.userId, currentPassword)).toBe(false);
  expect(await verifyCredential(database.db, person.userId, newPassword)).toBe(true);
  expect(await resolveSession(database.db, tokens.here)).not.toBeNull();
  expect(await resolveSession(database.db, tokens.elsewhere)).toBeNull();
  expect(await resolveSession(database.db, stranger)).not.toBeNull();

  const trace = await audits(), text = JSON.stringify(trace);
  expect(trace.map(row => row.companyId).sort()).toEqual([...person.companies].sort());
  expect(trace.every(row => row.actorId === person.userId)).toBe(true);
  expect(JSON.parse(trace[0].detailsJson)).toEqual({ sessionsRevoked: 1 });
  for (const secret of [currentPassword, newPassword, 'scrypt-v1', tokens.here]) expect(text).not.toContain(secret);
});
async function createAccountWithSession() {
  const other = await database.admin.$transaction(tx => createAccount(tx, { email: `autre-${randomBytes(6).toString('hex')}@example.invalid`, name: 'Autre', password: currentPassword, mfaKey: key }));
  return (await createAuthenticatedSession(database.db, other.userId)).token;
}

test('a wrong password or a wrong code changes nothing, and both get the same answer', async () => {
  const answers = await Promise.all([change({ currentPassword: 'Mauvais mot de passe' }), change({ code: code(9) })].map(attempt => attempt.catch(error => [error.status, error.message])));
  expect(answers[0]).toEqual([403, 'Mot de passe actuel ou code de sécurité incorrect.']);
  expect(answers[1]).toEqual(answers[0]);
  await expectNothingChanged();
});

test('a code that was already used is refused', async () => {
  const used = code();
  await change({ code: used });
  await expect(change({ currentPassword: newPassword, newPassword: 'Encore un autre 2028', code: used })).rejects.toThrow('incorrect');
  expect(await verifyCredential(database.db, person.userId, newPassword)).toBe(true);
});

test('the rules of a new password apply, before an attempt is spent', async () => {
  for (const refused of ['trop court', 'é'.repeat(600), currentPassword]) await expect(change({ newPassword: refused })).rejects.toMatchObject({ status: 422 });
  await expectNothingChanged();
  expect((await change()).sessionsRevoked).toBe(1);
});

test('attempts share the limit of the sign-in', async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) await reserveLogin(database.db, person.email, null, rateKey);
  await expect(change()).rejects.toMatchObject({ status: 429 });
  await expectNothingChanged();
});

test('two changes at the same instant: one wins', async () => {
  const results = await Promise.allSettled([change({ code: code() }), change({ code: code(1), newPassword: 'Autre mot de passe 2027' })]);
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  expect(await audits()).toHaveLength(2);
});

test('without a company to record it, the change is refused', async () => {
  await database.admin.companyMembership.deleteMany({ where: { userId: person.userId } });
  await expect(change()).rejects.toMatchObject({ status: 409 });
  await expectNothingChanged();
});
