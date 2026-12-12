import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { sealMfaSecret } from './mfa-secret';
import { hashPassword } from './password';
import { withUserScope } from './tenant-scope';
import { generateTotpSecret } from './totp';
import { authenticatorEnrollmentUri } from './totp-enrollment';

type Recovery = { email: string; lostPassword: boolean; lostPhone: boolean; operator: string; reason: string };
export type NewAccess = { email: string; password?: string; authenticatorUri?: string };

/** A refusal the operator can read and act upon. Nothing was changed. */
export class RecoveryError extends Error {}

/**
 * Replaces what the person has lost and closes all their sessions. Operator only:
 * never expose it as a route. `deliver` receives the new access, once, inside the
 * transaction: if it fails, the previous access stays valid.
 */
export async function restoreAccess(db: PrismaClient, input: Recovery, key: Buffer, deliver: (access: NewAccess) => Promise<void>, now = new Date()) {
  const operator = input.operator.trim(), reason = input.reason.trim(), email = input.email.trim().toLowerCase();
  if (!input.lostPassword && !input.lostPhone) throw new RecoveryError('Say what was lost: the password, the phone, or both.');
  if (!operator || operator.length > 120) throw new RecoveryError('The operator must be named.');
  if (reason.length < 5 || reason.length > 500) throw new RecoveryError('A reason of 5 to 500 characters is required.');
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new RecoveryError('Unknown account.');

  const access: NewAccess = { email };
  const password = input.lostPassword ? randomBytes(18).toString('base64url') : undefined;
  const passwordHash = password && await hashPassword(password);
  const secret = input.lostPhone ? generateTotpSecret() : undefined;

  return withUserScope(db, user.id, async tx => {
    const memberships = await tx.companyMembership.findMany({ where: { userId: user.id }, select: { companyId: true } });
    // The audit belongs to companies: without one, the change would leave no trace.
    if (!memberships.length) throw new RecoveryError('This account belongs to no company: the recovery could not be recorded.');
    if (passwordHash) {
      await tx.passwordCredential.upsert({ where: { userId: user.id }, create: { userId: user.id, passwordHash }, update: { passwordHash } });
      access.password = password;
    }
    if (secret) {
      const factor = { encryptedSecret: sealMfaSecret(secret, key, user.id), enabled: true, lastAcceptedStep: null };
      await tx.mfaFactor.upsert({ where: { userId: user.id }, create: { userId: user.id, ...factor }, update: factor });
      access.authenticatorUri = authenticatorEnrollmentUri(secret, email);
    }
    const sessions = await tx.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
    for (const { companyId } of memberships) {
      if (/^postgres(ql)?:/.test(process.env.DATABASE_URL ?? '')) await tx.$queryRaw`SELECT set_config('app.company_id', ${companyId}, true)`;
      await recordAudit(tx, { companyId, actorId: `operator:${operator}`, entityType: 'user', entityId: user.id, action: 'account.access_restored', details: { reason, password: input.lostPassword, phone: input.lostPhone, sessionsRevoked: sessions.count } });
    }
    await deliver(access);
    return { sessionsRevoked: sessions.count, companies: memberships.length };
  });
}
