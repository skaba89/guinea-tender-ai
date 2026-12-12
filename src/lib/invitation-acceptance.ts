import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { consumeMfaCode } from './mfa-repository';
import { openMfaSecret, sealMfaSecret } from './mfa-secret';
import { hashPassword, verifyPassword } from './password';
import { sessionDigest } from './session-token';
import { HttpError } from './tenant-route';
import { withCompanyScope } from './tenant-scope';
import { lockMembers, seatLimit } from './team-repository';
import { generateTotpSecret, matchTotpStep } from './totp';
import { authenticatorEnrollmentUri } from './totp-enrollment';

const gone = () => new HttpError(404, 'Cette invitation n’est plus valable. Demandez un nouveau lien à votre entreprise.');

// The pending secret travels sealed to the browser and back, bound to this
// invitation: nothing is written before the code has been confirmed.
const enrollmentContext = (invitationId: string) => `invitation:${invitationId}`;

/**
 * The invitee belongs to no company yet, so the row-level policy opens only the
 * invitation whose digest is announced in the transaction.
 */
async function findInvitation(db: PrismaClient, token: string) {
  let digest: string;
  try { digest = sessionDigest(token); } catch { throw gone(); }
  const invitation = await db.$transaction(async tx => {
    if (/^postgres(ql)?:/.test(process.env.DATABASE_URL ?? '')) await tx.$queryRaw`SELECT set_config('app.invitation_digest', ${digest}, true)`;
    return tx.companyInvitation.findUnique({ where: { tokenDigest: digest } });
  });
  if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) throw gone();
  return invitation;
}

export async function describeInvitation(db: PrismaClient, token: string, key: Buffer) {
  const invitation = await findInvitation(db, token);
  const company = await withCompanyScope(db, invitation.companyId, tx => tx.company.findUniqueOrThrow({ where: { id: invitation.companyId }, select: { legalName: true } }));
  const account = await db.user.findUnique({ where: { email: invitation.email }, select: { id: true } });
  const summary = { companyName: company.legalName, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt, hasAccount: Boolean(account) };
  if (account) return summary;
  const secret = generateTotpSecret();
  return { ...summary, enrollment: { uri: authenticatorEnrollmentUri(secret, invitation.email), sealed: sealMfaSecret(secret, key, enrollmentContext(invitation.id)) } };
}

type AcceptInput = { token: string; password: string; code: string; name?: string; sealed?: string };

/** Creates the account, or attaches the existing one after a full login, and joins the company. */
export async function acceptInvitation(db: PrismaClient, input: AcceptInput, key: Buffer, reserveAttempt: (email: string) => Promise<boolean>) {
  const invitation = await findInvitation(db, input.token);
  if (!await reserveAttempt(invitation.email)) throw new HttpError(429, 'Trop de tentatives. Réessayez dans dix minutes.');

  const existing = await db.user.findUnique({ where: { email: invitation.email }, include: { passwordCredential: true } });
  const account = existing
    ? await authenticate(db, existing, input, key)
    : await prepareAccount(invitation.id, input, key);

  try {
    await withCompanyScope(db, invitation.companyId, async tx => {
      await lockMembers(tx, invitation.companyId);
      const now = new Date();
      const consumed = await tx.companyInvitation.updateMany({ where: { id: invitation.id, companyId: invitation.companyId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { acceptedAt: now } });
      if (consumed.count !== 1) throw gone();
      if (await tx.companyMembership.count({ where: { companyId: invitation.companyId } }) >= await seatLimit(tx, invitation.companyId, now)) {
        throw new HttpError(409, 'L’entreprise a atteint sa limite de places.');
      }
      if (account.create) {
        await tx.user.create({ data: { id: account.userId, email: invitation.email, name: account.create.name } });
        await tx.passwordCredential.create({ data: { userId: account.userId, passwordHash: account.create.passwordHash } });
        await tx.mfaFactor.create({ data: { userId: account.userId, enabled: true, encryptedSecret: account.create.encryptedSecret, lastAcceptedStep: account.create.step } });
      }
      await tx.companyMembership.create({ data: { companyId: invitation.companyId, userId: account.userId, role: invitation.role } });
      await recordAudit(tx, { companyId: invitation.companyId, actorId: account.userId, entityType: 'invitation', entityId: invitation.id, action: 'invitation.accepted', details: { role: invitation.role, newAccount: Boolean(account.create) } });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new HttpError(409, 'Ce compte existe déjà ou est déjà membre. Rechargez la page.');
    throw error;
  }
  return { userId: account.userId, companyId: invitation.companyId };
}

type Account = { userId: string; create?: { name: string; passwordHash: string; encryptedSecret: string; step: number } };

async function authenticate(db: PrismaClient, user: { id: string; passwordCredential: { passwordHash: string } | null }, input: AcceptInput, key: Buffer): Promise<Account> {
  // Whoever holds the link still has to prove that the existing account is theirs.
  const valid = user.passwordCredential && await verifyPassword(input.password, user.passwordCredential.passwordHash);
  if (!valid || !await consumeMfaCode(db, user.id, input.code, key)) throw new HttpError(403, 'Mot de passe ou code de sécurité incorrect.');
  return { userId: user.id };
}

async function prepareAccount(invitationId: string, input: AcceptInput, key: Buffer): Promise<Account> {
  if (!input.name || !input.sealed || input.password.length < 12) throw new HttpError(422, 'Indiquez votre nom et un mot de passe d’au moins 12 caractères.');
  let secret: Buffer;
  try { secret = openMfaSecret(input.sealed, key, enrollmentContext(invitationId)); } catch { throw new HttpError(400, 'Inscription expirée, rechargez la page.'); }
  const step = matchTotpStep(secret, input.code, Math.floor(Date.now() / 1000), null);
  if (step === null) throw new HttpError(403, 'Code de sécurité incorrect. Vérifiez l’heure de votre téléphone.');
  const userId = randomUUID();
  return { userId, create: { name: input.name, passwordHash: await hashPassword(input.password), encryptedSecret: sealMfaSecret(secret, key, userId), step } };
}
