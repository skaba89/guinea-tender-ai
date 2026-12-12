// Operator command: gives access back to someone who lost their password or their phone.
// Check the person's identity first, by a known channel: --reason records how.
//   DATABASE_URL=<web role> MFA_ENCRYPTION_KEY_HEX=... bun scripts/restore-access.ts --email a@b.c \
//     --lost password --lost phone --operator "A B" --reason "Identity checked by phone" --access-file /private/a.txt
// The new password or authenticator link is written once to --access-file (mode 0600),
// never printed and never sent. All the person's sessions are closed.
import { rm, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { RecoveryError, restoreAccess } from '../src/lib/account-recovery';

const { values } = parseArgs({ options: { email: { type: 'string' }, lost: { type: 'string', multiple: true }, operator: { type: 'string' }, reason: { type: 'string' }, 'access-file': { type: 'string' } } });
const input = z.object({
  email: z.string().trim().email().max(254),
  lost: z.array(z.enum(['password', 'phone'])).min(1),
  operator: z.string(), reason: z.string(),
  file: z.string().min(1),
  key: z.string().regex(/^[a-fA-F0-9]{64}$/),
}).parse({ ...values, file: values['access-file'], key: process.env.MFA_ENCRYPTION_KEY_HEX });

const db = new PrismaClient();
let written = false;
try {
  const { sessionsRevoked } = await restoreAccess(db, { email: input.email, lostPassword: input.lost.includes('password'), lostPhone: input.lost.includes('phone'), operator: input.operator, reason: input.reason }, Buffer.from(input.key, 'hex'), async access => {
    const lines = [`Compte : ${access.email}`, access.password && `Mot de passe : ${access.password}`, access.authenticatorUri && `Application d’authentification : ${access.authenticatorUri}`];
    await writeFile(input.file, lines.filter(Boolean).join('\n') + '\n', { flag: 'wx', mode: 0o600 });
    written = true;
  });
  console.log(`Access restored, ${sessionsRevoked} session(s) closed. New access written to ${input.file}; hand it over in person, then delete it.`);
} catch (error) {
  // The change was rolled back: the file would hold an access that does not work.
  if (written) await rm(input.file, { force: true });
  if (!(error instanceof RecoveryError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally { await db.$disconnect(); }
