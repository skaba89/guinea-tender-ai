import { readFileSync } from 'node:fs';
import { totpCode } from '../../src/lib/totp';

/** One of the files written by create-demo-company.ts: e-mail, password, authenticator link. */
export function readAccount(file: string) {
  const [email, password, enrollment] = readFileSync(file, 'utf8').split('\n');
  const secret = base32(new URL(enrollment).searchParams.get('secret')!);
  /** What the sign-in form sends. A code is accepted once. */
  return { credentials: () => ({ email, password, code: totpCode(secret, Math.floor(Date.now() / 30000)) }) };
}

function base32(text: string) {
  let bits = '';
  for (const char of text.replace(/=+$/, '')) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0');
  return Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
}
