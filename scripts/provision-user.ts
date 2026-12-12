// Operator command: creates one user with a password and an enabled TOTP factor.
// The password is read from PROVISION_PASSWORD; the authenticator URI is a secret,
// written once to the file given as --enrollment-file (mode 0600), never printed.
//   PROVISION_PASSWORD=... MFA_ENCRYPTION_KEY_HEX=... bun scripts/provision-user.ts --email a@b.c --name "A B" --enrollment-file /private/a.txt
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { hashPassword } from '../src/lib/password';
import { sealMfaSecret } from '../src/lib/mfa-secret';
import { authenticatorEnrollmentUri } from '../src/lib/totp-enrollment';

const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' }, 'enrollment-file': { type: 'string' } } });
const input = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(1).max(200),
  file: z.string().min(1),
  password: z.string().min(12).max(1024),
  key: z.string().regex(/^[a-fA-F0-9]{64}$/),
}).parse({ email: values.email, name: values.name, file: values['enrollment-file'], password: process.env.PROVISION_PASSWORD, key: process.env.MFA_ENCRYPTION_KEY_HEX });

const db = new PrismaClient();
try {
  const secret = randomBytes(20), passwordHash = await hashPassword(input.password);
  await db.$transaction(async tx => {
    const user = await tx.user.create({ data: { email: input.email, name: input.name } });
    await tx.passwordCredential.create({ data: { userId: user.id, passwordHash } });
    await tx.mfaFactor.create({ data: { userId: user.id, enabled: true, encryptedSecret: sealMfaSecret(secret, Buffer.from(input.key, 'hex'), user.id) } });
    // Inside the transaction: if the file cannot be written, no unusable account is left behind.
    await writeFile(input.file, authenticatorEnrollmentUri(secret, input.email) + '\n', { flag: 'wx', mode: 0o600 });
  });
  console.log(`User created. Authenticator enrollment written to ${input.file}; delete it after use.`);
} finally { await db.$disconnect(); }
