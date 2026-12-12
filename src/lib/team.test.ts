/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { createCompany, createUser, openTestDatabase } from '../test-support/database';
import { acceptInvitation, describeInvitation } from './invitation-acceptance';
import { consumeMfaCode } from './mfa-repository';
import { sealMfaSecret } from './mfa-secret';
import { hashPassword } from './password';
import { changeMemberRole, getTeam, inviteMember, removeMember, revokeInvitation } from './team-repository';
import { authorizeCompany } from './company-authorization';
import { totpCode } from './totp';

const key = randomBytes(32), password = 'Mot de passe jetable 2026';
const step = () => Math.floor(Date.now() / 30000);
const allow = async () => true;
let database: Awaited<ReturnType<typeof openTestDatabase>>;

beforeAll(async () => { database = await openTestDatabase(); }, 60000);
afterAll(() => database.close());

async function team(...roles: string[]) {
  const users = await Promise.all(roles.map(role => createUser(database.admin, role)));
  const company = await createCompany(database.admin, Object.fromEntries(users.map((user, index) => [user.id, roles[index]])));
  return { companyId: company.id, users: users.map(user => user.id) };
}
function secretOf(uri: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', text = new URL(uri).searchParams.get('secret')!;
  const bits = [...text].map(letter => alphabet.indexOf(letter).toString(2).padStart(5, '0')).join('');
  return Buffer.from(Array.from({ length: 20 }, (_, index) => parseInt(bits.slice(index * 8, index * 8 + 8), 2)));
}
async function invite(companyId: string, owner: string, role: 'member' | 'owner' = 'member') {
  return inviteMember(database.db, owner, { companyId, email: `invite-${randomUUID()}@example.invalid`, role });
}
async function enroll(token: string) {
  const { enrollment } = await describeInvitation(database.db, token, key) as { enrollment: { uri: string; sealed: string } };
  return { token, password, name: 'Nouvelle personne', sealed: enrollment.sealed, code: totpCode(secretOf(enrollment.uri), step()) };
}

test('a new person joins once with a password and a confirmed code', async () => {
  const { db, admin } = database, { companyId, users: [owner] } = await team('owner');
  const invitation = await invite(companyId, owner);
  expect((await admin.companyInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).tokenDigest).not.toContain(invitation.token);
  const input = await enroll(invitation.token);

  await expect(acceptInvitation(db, { ...input, code: '000000' }, key, allow)).rejects.toThrow('Code de sécurité');
  await expect(acceptInvitation(db, { ...input, password: 'court' }, key, allow)).rejects.toThrow('12 caractères');
  await expect(acceptInvitation(db, input, key, async () => false)).rejects.toThrow('Trop de tentatives');
  expect(await admin.user.count({ where: { email: invitation.email } })).toBe(0);

  const twice = await Promise.allSettled([acceptInvitation(db, input, key, allow), acceptInvitation(db, input, key, allow)]);
  expect(twice.filter(result => result.status === 'fulfilled').length).toBe(1);
  const user = await admin.user.findUniqueOrThrow({ where: { email: invitation.email }, include: { memberships: true, mfaFactor: true } });
  expect(user.memberships.map(item => [item.companyId, item.role])).toEqual([[companyId, 'member']]);
  expect(user.mfaFactor!.enabled).toBe(true);
  expect(await consumeMfaCode(db, user.id, input.code, key)).toBe(false);
  await expect(acceptInvitation(db, input, key, allow)).rejects.toThrow('plus valable');
}, 30000);

test('holding a link is not enough to attach an existing account', async () => {
  const { db, admin } = database, { companyId, users: [owner] } = await team('owner');
  const person = await createUser(admin, 'Existant'), secret = randomBytes(20);
  await admin.passwordCredential.create({ data: { userId: person.id, passwordHash: await hashPassword(password) } });
  await admin.mfaFactor.create({ data: { userId: person.id, enabled: true, encryptedSecret: sealMfaSecret(secret, key, person.id) } });
  const invitation = await inviteMember(db, owner, { companyId, email: person.email.toUpperCase(), role: 'approver' });
  expect(await describeInvitation(db, invitation.token, key)).not.toHaveProperty('enrollment');
  const code = totpCode(secret, step());
  await expect(acceptInvitation(db, { token: invitation.token, password: 'Un autre mot de passe', code }, key, allow)).rejects.toThrow('incorrect');
  await acceptInvitation(db, { token: invitation.token, password, code }, key, allow);
  expect(await authorizeCompany(db, person.id, companyId, 'bid:approve')).toBe(true);
}, 30000);

test('revoked, expired and unknown links are refused', async () => {
  const { db, admin } = database, { companyId, users: [owner, member] } = await team('owner', 'member');
  const revoked = await invite(companyId, owner);
  await revokeInvitation(db, owner, { companyId, invitationId: revoked.id });
  await expect(describeInvitation(db, revoked.token, key)).rejects.toThrow('plus valable');
  await expect(revokeInvitation(db, owner, { companyId, invitationId: revoked.id })).rejects.toThrow('plus en attente');
  const expired = await invite(companyId, owner);
  await admin.companyInvitation.update({ where: { id: expired.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await expect(describeInvitation(db, expired.token, key)).rejects.toThrow('plus valable');
  await expect(describeInvitation(db, randomBytes(32).toString('base64url'), key)).rejects.toThrow('plus valable');
  await expect(inviteMember(db, member, { companyId, email: 'x@example.invalid', role: 'owner' })).rejects.toThrow('Forbidden');
  expect((await getTeam(db, member, companyId)).invitations).toEqual([]);
});

test('seats of the smallest plan apply without a subscription', async () => {
  const { companyId, users: [owner] } = await team('owner', 'member');
  await invite(companyId, owner);
  await expect(invite(companyId, owner)).rejects.toThrow('Limite de 3 places');
});

test('two owners removing each other at the same instant leave one owner', async () => {
  const { db, admin } = database, { companyId, users: [first, second] } = await team('owner', 'owner');
  const results = await Promise.allSettled([removeMember(db, first, { companyId, userId: second }), removeMember(db, second, { companyId, userId: first })]);
  expect(results.filter(result => result.status === 'fulfilled').length).toBe(1);
  const owners = await admin.companyMembership.findMany({ where: { companyId, role: 'owner' } });
  expect(owners.length).toBe(1);
  await expect(removeMember(db, owners[0].userId, { companyId, userId: owners[0].userId })).rejects.toThrow('au moins un propriétaire');
  await expect(changeMemberRole(db, owners[0].userId, { companyId, userId: owners[0].userId, expectedRole: 'owner', role: 'viewer' })).rejects.toThrow('au moins un propriétaire');
});

test('two owners demoting each other at the same instant leave one owner', async () => {
  const { db, admin } = database, { companyId, users: [first, second] } = await team('owner', 'owner');
  await Promise.allSettled([[first, second], [second, first]].map(([actor, target]) => changeMemberRole(db, actor, { companyId, userId: target, expectedRole: 'owner', role: 'member' })));
  expect(await admin.companyMembership.count({ where: { companyId, role: 'owner' } })).toBe(1);
});

test('removal cuts access, releases work and revokes the invitations of that person', async () => {
  const { db, admin } = database, { companyId, users: [owner, leaving] } = await team('owner', 'owner');
  const invitation = await invite(companyId, leaving);
  await admin.notificationPreference.create({ data: { companyId, userId: leaving, channel: 'email', template: 'deadline_reminder', enabled: true } });
  await removeMember(db, owner, { companyId, userId: leaving });
  expect(await authorizeCompany(db, leaving, companyId, 'company:read')).toBe(false);
  await expect(describeInvitation(db, invitation.token, key)).rejects.toThrow('plus valable');
  expect(await admin.notificationPreference.count({ where: { companyId } })).toBe(0);
});
