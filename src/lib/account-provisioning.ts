import type { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { sealMfaSecret } from './mfa-secret';
import { hashPassword } from './password';

/** Creates a user with a password and an enabled TOTP factor. The returned secret is never stored in clear. */
export async function createAccount(tx: Prisma.TransactionClient, input: { email: string; name: string; password: string; mfaKey: Buffer }) {
  const totpSecret = randomBytes(20);
  const user = await tx.user.create({ data: { email: input.email, name: input.name } });
  await tx.passwordCredential.create({ data: { userId: user.id, passwordHash: await hashPassword(input.password) } });
  await tx.mfaFactor.create({ data: { userId: user.id, enabled: true, encryptedSecret: sealMfaSecret(totpSecret, input.mfaKey, user.id) } });
  return { userId: user.id, totpSecret };
}
