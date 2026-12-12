// Checks a running demonstration from outside, through its public address.
//   bun deploy/demo/check.ts https://host ~/tender360-demo/accounts/owner.txt
// Uses one of the 5 sign-ins allowed per account and network in 10 minutes.
import { readFileSync } from 'node:fs';
import { totpCode } from '../../src/lib/totp';

const [origin, accountFile] = process.argv.slice(2);
if (!origin || !accountFile) throw Error('usage: check.ts <origin> <account file>');
const [email, password, enrollment] = readFileSync(accountFile, 'utf8').split('\n');
const failures: string[] = [];
function check(name: string, ok: boolean) { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`); if (!ok) failures.push(name); }
const get = (path: string, cookie = '') => fetch(origin + path, { redirect: 'manual', headers: { cookie } });

const home = await get('/');
const policy = home.headers.get('content-security-policy') ?? '';
check('public page', home.status === 200);
check('not indexed', home.headers.get('x-robots-tag')?.includes('noindex') ?? false);
check('content security policy with a nonce, no framing', policy.includes("'nonce-") && policy.includes("frame-ancestors 'none'"));
check('strict transport security', home.headers.has('strict-transport-security'));
check('database ready', (await get('/api/ready')).status === 200);
check('workspace closed without a session', [302, 303, 307, 308].includes((await get('/workspace')).status));
check('company data closed without a session', (await get('/api/companies')).status === 401);
check('former demonstration routes absent', (await Promise.all(['/api/seed', '/api/tenders', '/api/stats'].map(async path => (await get(path)).status))).every(status => status === 404));

const signIn = (from: string) => fetch(origin + '/api/auth/login', {
  method: 'POST', headers: { origin: from, 'content-type': 'application/json' },
  body: JSON.stringify({ email, password, code: totpCode(base32(new URL(enrollment).searchParams.get('secret')!), Math.floor(Date.now() / 30000)) }),
});
check('sign-in refused from another site', (await signIn('https://example.invalid')).status === 403);
const login = await signIn(origin);
const setCookie = login.headers.get('set-cookie') ?? '';
check(`sign-in (${login.status})`, login.status === 200);
check('session cookie Secure, HttpOnly, SameSite=Strict', /secure/i.test(setCookie) && /httponly/i.test(setCookie) && /samesite=strict/i.test(setCookie));
const cookie = setCookie.split(';')[0];
const companies = await (await get('/api/companies', cookie)).text();
check('fictitious company visible', companies.includes('(fictive)'));
await fetch(origin + '/api/auth/logout', { method: 'POST', headers: { origin, cookie } });
check('signing out ends the session', (await get('/api/companies', cookie)).status === 401);
if (failures.length) process.exit(1);

function base32(text: string) {
  let bits = '';
  for (const char of text.replace(/=+$/, '')) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0');
  return Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
}
