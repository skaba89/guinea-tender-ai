// Proves the production of documents on a DISPOSABLE demonstration (demo.yml). Never run it
// on an installed one: it adds fictitious work to the company and stops containers.
//   bun deploy/demo/document-check.ts <origin> <accounts/member.txt> <output directory>
// Through the public address: bid, memoir, offer and vault file, then one complete dossier
// downloaded normally, one after a clean stop of the worker, one after it was killed.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { readAccount } from './account';

const [origin, accountFile, output] = process.argv.slice(2);
if (process.env.DEMO_DISPOSABLE !== 'true' || !output) throw Error('usage: DEMO_DISPOSABLE=true document-check.ts <origin> <account file> <output directory>');
const worker = 'tender360-demo-tender360-demo-documents-1';
const docker = (...args: string[]) => execFileSync('docker', args, { stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
function check(name: string, ok: boolean) { if (!ok) throw Error(`FAILED ${name}`); console.log(`ok     ${name}`); }

let cookie = '';
async function call<T>(path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(origin + path, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { cookie, origin, ...(form ? {} : { 'content-type': 'application/json' }) }, body: form ? body : JSON.stringify(body) });
  if (!response.ok) throw Error(`${path}: ${response.status} ${await response.text()}`);
  if (path === '/api/auth/login') cookie = response.headers.get('set-cookie')!.split(';')[0];
  return response.json() as Promise<T>;
}
await call('/api/auth/login', readAccount(accountFile).credentials());
const sql = (query: string) => docker('exec', 'tender360-demo-tender360-demo-db-1', 'psql', '-qAt', '-U', 'tender360_owner', '-d', 'tender360', '-c', query);
const companyId = sql('SELECT id FROM "Company"');
// A fictitious open notice: this test must not depend on the notices collected that day.
const now = Date.now(), observationId = 'document-check', sourceId = 'fictitious', externalReference = 'FICTIF-0001';
const payload = { sourceId, externalReference, title: '[Fictif] Avis de controle', issuer: 'Acheteur fictif', sourceUrl: 'https://example.invalid/avis', country: 'GN', fetchedAt: new Date(now).toISOString(), publishedAt: null, deadlineAt: new Date(now + 30 * 86400000).toISOString(), status: 'open', provenance: 'verified_source' };
sql(`INSERT INTO "TenderObservationVersion" (id, identity, fingerprint, "sourceId", "externalReference", provenance, "payloadJson", "fetchedAt") VALUES ('${observationId}', '${JSON.stringify([sourceId, externalReference])}', 'f', '${sourceId}', '${externalReference}', 'verified_source', '${JSON.stringify(payload)}', now())`);

for (const name of ['first', 'second', 'third']) {
  const started = performance.now(), { items } = await call<{ items: unknown[] }>(`/api/opportunities?companyId=${companyId}`);
  console.log(`       opportunities, ${name} request: ${Math.round(performance.now() - started)} ms, ${items.length} on the page, ${sql('SELECT count(*) FROM "TenderObservationVersion"')} notices stored`);
}
const { id: bidDraftId } = await call<{ id: string }>('/api/bids/drafts', { companyId, title: '[Fictif] Dossier de contrôle', observationId });
await call('/api/memoir/save', { companyId, bidDraftId, sectionKey: 'methodology', body: 'Texte fictif : réunion de lancement, puis comité de suivi.', citations: [], expectedVersion: 0, origin: 'manual' });
const { id: offerId } = await call<{ id: string }>('/api/finance/offers', { companyId, title: '[Fictif] Offre de contrôle', currency: 'GNF', bidDraftId, discountBasisPoints: 0, taxRuleIds: [], unitCosts: { one: '7654321' },
  lines: [{ id: 'one', reference: '', designation: '[Fictif] Prestation', unit: 'u', quantity: '2', unitPriceMinor: '9000000', discountBasisPoints: 0 }] });
const piece = new FormData();
piece.set('data', JSON.stringify({ companyId, kind: 'rccm', label: '[Fictif] RCCM', reference: null, reusable: true, issuedOn: null, expiresOn: null }));
piece.set('file', new File(['%PDF-1.4\n% Fichier fictif\n%%EOF\n'], 'rccm.pdf', { type: 'application/pdf' }));
const { id: pieceId } = await call<{ id: string }>('/api/vault/documents', piece);

type Job = { id: string; status: string; progress: number; outputSha256: string | null; errorCode: string | null };
const request = () => call<Job>('/api/documents', { companyId, bidDraftId, kind: 'dossier_zip', offerId, pieceIds: [pieceId], letter: { signatoryName: 'Personne Fictive', signatoryRole: 'Gérante', place: 'Conakry', validityDays: 90 } });
async function waitFor(id: string, statuses: string[], seconds: number) {
  const started = Date.now();
  while (Date.now() - started < seconds * 1000) {
    const job = (await call<{ jobs: Job[] }>(`/api/documents?companyId=${companyId}`)).jobs.find(item => item.id === id)!;
    if (statuses.includes(job.status)) return { job, seconds: (Date.now() - started) / 1000 };
    if (job.status === 'failed') throw Error(`production failed: ${job.errorCode}`);
    await sleep(100);
  }
  throw Error(`not ${statuses} after ${seconds} s`);
}
async function download(id: string, name: string, seconds: number) {
  const done = await waitFor(id, ['ready'], seconds);
  const bytes = Buffer.from(await (await fetch(`${origin}/api/documents/download?companyId=${companyId}&jobId=${id}`, { headers: { cookie } })).arrayBuffer());
  check(`${name}: downloaded after ${done.seconds.toFixed(1)} s, ${bytes.length} bytes, with the announced SHA-256`, createHash('sha256').update(bytes).digest('hex') === done.job.outputSha256);
  mkdirSync(output, { recursive: true }); writeFileSync(join(output, `${name}.zip`), bytes);
}

await download((await request()).id, 'normal', 120);
// After a worker that died, the engine erases them itself within 10 minutes.
check('the texts do not stay in the exchange directory', docker('exec', 'tender360-demo-tender360-demo-render-1', 'find', '/data/exchange', '-type', 'f') === '/data/exchange/out/alive');

const stopped = await request();
await waitFor(stopped.id, ['running'], 60);
docker('stop', worker);
check('a worker stopped during a production gives its job back', (await waitFor(stopped.id, ['queued', 'ready'], 5)).job.status === 'queued');
// The person who waits is told that the service does not answer, and that the request is kept.
const browser = await chromium.launch(), context = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'fr-FR' });
const [cookieName, ...cookieValue] = cookie.split('=');
await context.addCookies([{ name: cookieName, value: cookieValue.join('='), url: origin }]);
const page = await context.newPage(), warning = page.getByText('Le service de production ne répond pas. Votre demande est conservée');
await page.goto(`${origin}/workspace/proposals`);
await warning.waitFor({ timeout: 100_000 });
check('the page says that the production service does not answer', true);
await page.screenshot({ path: join(output, 'service-arrete.png'), fullPage: true });
docker('start', worker);
await download(stopped.id, 'after-stop', 120);
await warning.waitFor({ state: 'detached', timeout: 30_000 });
check('the warning goes away once the worker is back', true);
await browser.close();

const killed = await request();
await waitFor(killed.id, ['running'], 60);
docker('kill', worker);
check('a worker killed during a production leaves its job running', (await waitFor(killed.id, ['running', 'ready'], 5)).job.status === 'running');
docker('start', worker);
// Nobody gave the job back: it is taken again when its lease of 3 minutes runs out.
await download(killed.id, 'after-kill', 300);
