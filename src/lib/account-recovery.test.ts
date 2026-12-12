/// <reference types="bun-types" />
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { createCompany, openTestDatabase } from '../test-support/database';
import { createAccount } from './account-provisioning';
import { restoreAccess, type NewAccess } from './account-recovery';
import { verifyCredential } from './credential-repository';
import { consumeMfaCode } from './mfa-repository';
import { createAuthenticatedSession, resolveSession } from './session-repository';
import { totpCode } from './totp';

const key = randomBytes(32), oldPassword = 'Ancien mot de passe 2026';
let database: Awaited<ReturnType<typeof openTestDatabase>>;
let person: { userId: string; email: string; totpSecret: Buffer; companies: string[] };
const asked = { operator: 'Operatrice Test', reason: 'Identite verifiee au telephone' };

beforeAll(async () => { database = await openTestDatabase(); }, 60000);
afterAll(async () => { await database.close(); });
beforeEach(async () => {
  const email = `perdu-${randomBytes(6).toString('hex')}@example.invalid`;
  const account = await database.admin.$transaction(tx => createAccount(tx, { email, name: 'Personne Test', password: oldPassword, mfaKey: key }));
  const companies = [await createCompany(database.admin, { [account.userId]: 'member' }), await createCompany(database.admin, { [account.userId]: 'owner' })];
  person = { ...account, email, companies: companies.map(company => company.id) };
});

async function restore(lost: { lostPassword: boolean; lostPhone: boolean }, change: Partial<typeof asked> = {}) {
  let access: NewAccess | undefined;
  const result = await restoreAccess(database.db, { email: person.email, ...lost, ...asked, ...change }, key, async value => { access = value; });
  return { ...result, access: access! };
}
const audits = () => database.admin.auditEvent.findMany({ where: { entityId: person.userId, action: 'account.access_restored' } });
const accepts = (secret: Uint8Array) => { const now = Math.floor(Date.now() / 1000); return consumeMfaCode(database.db, person.userId, totpCode(secret, Math.floor(now / 30)), key, now); };
/** What an authenticator application reads from the link. */
function secretOf(uri: string) {
  const bits = [...new URL(uri).searchParams.get('secret')!].map(letter => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0')).join('');
  return Buffer.from(Array.from({ length: 20 }, (_, index) => parseInt(bits.slice(index * 8, index * 8 + 8), 2)));
}

test('a lost password and phone are replaced, sessions closed, and every company keeps a trace', async () => {
  const sessions = [await createAuthenticatedSession(database.db, person.userId), await createAuthenticatedSession(database.db, person.userId)];
  const { access, sessionsRevoked, companies } = await restore({ lostPassword: true, lostPhone: true });
  expect({ sessionsRevoked, companies }).toEqual({ sessionsRevoked: 2, companies: 2 });
  for (const { token } of sessions) expect(await resolveSession(database.db, token)).toBeNull();
  expect(await verifyCredential(database.db, person.userId, oldPassword)).toBe(false);
  expect(await verifyCredential(database.db, person.userId, access.password!)).toBe(true);
  expect(await accepts(person.totpSecret)).toBe(false);
  expect(await accepts(secretOf(access.authenticatorUri!))).toBe(true);

  const trace = await audits();
  expect(trace.map(row => row.companyId).sort()).toEqual([...person.companies].sort());
  expect(trace.every(row => row.actorId === 'operator:Operatrice Test')).toBe(true);
  expect(JSON.parse(trace[0].detailsJson)).toEqual({ reason: asked.reason, password: true, phone: true, sessionsRevoked: 2 });
  expect(JSON.stringify(trace)).not.toContain(access.password!);
  expect(JSON.stringify(trace)).not.toContain(new URL(access.authenticatorUri!).searchParams.get('secret')!);
});

test('only what was lost is replaced', async () => {
  const phone = await restore({ lostPassword: false, lostPhone: true });
  expect(phone.access.password).toBeUndefined();
  expect(await verifyCredential(database.db, person.userId, oldPassword)).toBe(true);
  const secret = secretOf(phone.access.authenticatorUri!);
  const password = await restore({ lostPassword: true, lostPhone: false });
  expect(password.access.authenticatorUri).toBeUndefined();
  expect(await accepts(secret)).toBe(true);
});

test('the previous access stays valid when the new one cannot be delivered', async () => {
  const { token } = await createAuthenticatedSession(database.db, person.userId);
  const failed = restoreAccess(database.db, { email: person.email, lostPassword: true, lostPhone: true, ...asked }, key, async () => { throw new Error('disk full'); });
  await expect(failed).rejects.toThrow('disk full');
  expect(await verifyCredential(database.db, person.userId, oldPassword)).toBe(true);
  expect(await accepts(person.totpSecret)).toBe(true);
  expect(await resolveSession(database.db, token)).not.toBeNull();
  expect(await audits()).toHaveLength(0);
});

test('nothing changes without an operator, a reason, a loss, or a company to record it', async () => {
  await expect(restore({ lostPassword: true, lostPhone: false }, { operator: ' ' })).rejects.toThrow('operator');
  await expect(restore({ lostPassword: true, lostPhone: false }, { reason: 'ok' })).rejects.toThrow('reason');
  await expect(restore({ lostPassword: false, lostPhone: false })).rejects.toThrow('lost');
  await database.admin.companyMembership.deleteMany({ where: { userId: person.userId } });
  await expect(restore({ lostPassword: true, lostPhone: true })).rejects.toThrow('no company');
  expect(await verifyCredential(database.db, person.userId, oldPassword)).toBe(true);
});
