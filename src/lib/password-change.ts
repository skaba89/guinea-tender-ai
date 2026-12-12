import type { PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { consumeMfaCode } from './mfa-repository';
import { hashPassword, passwordLengthIsValid, verifyPassword } from './password';
import { HttpError } from './tenant-route';
import { withUserScope } from './tenant-scope';

type Session = { userId: string; sessionId: string };
type Change = { currentPassword: string; newPassword: string; code: string };

/**
 * A signed-in person replaces their password. An open session is not enough: they prove
 * again who they are, within the same attempt limit as a sign-in. Their other sessions
 * are closed, the one they are using stays.
 */
export async function changePassword(db: PrismaClient, session: Session, input: Change, key: Buffer, reserveAttempt: (email: string) => Promise<boolean>, now = new Date()) {
  const { userId, sessionId } = session;
  if (!passwordLengthIsValid(input.newPassword)) throw new HttpError(422, 'Choisissez un mot de passe d’au moins 12 caractères.');
  if (input.newPassword === input.currentPassword) throw new HttpError(422, 'Le nouveau mot de passe doit être différent de l’actuel.');

  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordCredential: { select: { passwordHash: true } } } });
  if (!await reserveAttempt(user.email)) throw new HttpError(429, 'Trop de tentatives. Réessayez dans dix minutes.');
  const currentHash = user.passwordCredential?.passwordHash;
  // Same answer for both, so that a password cannot be guessed without the phone.
  if (!currentHash || !await verifyPassword(input.currentPassword, currentHash) || !await consumeMfaCode(db, userId, input.code, key)) {
    throw new HttpError(403, 'Mot de passe actuel ou code de sécurité incorrect.');
  }
  const passwordHash = await hashPassword(input.newPassword);

  return withUserScope(db, userId, async tx => {
    const memberships = await tx.companyMembership.findMany({ where: { userId }, select: { companyId: true } });
    // The audit belongs to companies: without one, the change would leave no trace.
    if (!memberships.length) throw new HttpError(409, 'Votre compte n’est rattaché à aucune entreprise : le changement ne peut pas être enregistré.');
    // Only the password that was just verified is replaced, not one set meanwhile.
    const changed = await tx.passwordCredential.updateMany({ where: { userId, passwordHash: currentHash }, data: { passwordHash } });
    if (changed.count !== 1) throw new HttpError(409, 'Le mot de passe vient d’être changé ailleurs. Reconnectez-vous.');
    const sessions = await tx.authSession.updateMany({ where: { userId, revokedAt: null, expiresAt: { gt: now }, id: { not: sessionId } }, data: { revokedAt: now } });
    for (const { companyId } of memberships) {
      if (/^postgres(ql)?:/.test(process.env.DATABASE_URL ?? '')) await tx.$queryRaw`SELECT set_config('app.company_id', ${companyId}, true)`;
      await recordAudit(tx, { companyId, actorId: userId, entityType: 'user', entityId: userId, action: 'account.password_changed', details: { sessionsRevoked: sessions.count } });
    }
    return { sessionsRevoked: sessions.count };
  });
}
