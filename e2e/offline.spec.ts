import { expect, test } from '@playwright/test';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { api, companies, session } from './support';

const companyId = companies.main;

/**
 * The browser reaches the server through this proxy. Cutting it also cuts the service
 * worker, which the "offline" mode of the browser tools does not always do.
 */
async function openNetwork() {
  let passed = 0;
  const server = http.createServer((request, response) => {
    passed += 1;
    const target = http.request(request.url!, { method: request.method, headers: request.headers, agent: false }, answer => {
      response.writeHead(answer.statusCode!, answer.rawHeaders);
      answer.pipe(response);
    });
    target.on('error', () => response.destroy());
    response.on('close', () => target.destroy());
    request.pipe(target);
  });
  const listen = (port: number) => new Promise<void>(resolve => { server.listen(port, '127.0.0.1', resolve); });
  await listen(0);
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    passed: () => passed,
    cut: () => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); }),
    restore: () => listen(port),
  };
}

test('a bid kept on the device opens, changes and survives a reload without a network, then reaches the server', async ({ browser }) => {
  const network = await openNetwork();
  const context = await browser.newContext({ storageState: session('member'), proxy: { server: network.url, bypass: '<-loopback>' } });
  const page = await context.newPage();
  // Requests fail while the network is cut. Anything else, a blocked script above all, is a defect.
  const problems: string[] = [];
  page.on('console', message => { if (message.type() === 'error' && !/^Failed to load resource: net::ERR_/.test(message.text())) problems.push(message.text()); });
  page.on('pageerror', error => problems.push(error.message));

  const { opportunities } = (await api(page, 'GET', `/api/companies/opportunities?companyId=${companyId}`)).body as { opportunities: { title: string; observationId: string }[] };
  const notice = opportunities.find(item => item.title.includes('gestion hospitalière'))!;
  const title = '[Fictif] Logiciels hospitaliers, hors connexion';
  const bid = await api(page, 'POST', '/api/bids/drafts', { companyId, title, observationId: notice.observationId });
  expect(bid.status).toBe(201);
  const draftId = (bid.body as { id: string }).id;
  const onServer = async () => (await api(page, 'GET', `/api/offline/snapshot?companyId=${companyId}&draftId=${draftId}`)).body as { draft: { title: string }; sections: { sectionKey: string; body: string }[]; comments: { body: string }[] };

  await page.goto(`/workspace/bids/${draftId}`);
  await page.getByRole('button', { name: 'Garder sur cet appareil' }).click();
  await expect(page.getByRole('link', { name: 'Ouvrir la copie de travail hors connexion' })).toBeVisible();
  await page.waitForFunction(async () => Boolean(await caches.match('/offline')));
  expect(network.passed()).toBeGreaterThan(0);

  // The stored page must carry, in its own headers, the nonce of every one of its scripts.
  const shell = await page.evaluate(async () => {
    const response = (await caches.match('/offline'))!;
    return { policy: response.headers.get('content-security-policy') ?? '', scripts: (await response.text()).match(/<script[^>]*>/g) ?? [] };
  });
  expect(shell.scripts.length).toBeGreaterThan(0);
  if (shell.policy.includes('script-src')) {
    const nonce = shell.policy.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce).toBeTruthy();
    expect(shell.scripts.filter(tag => !tag.includes(`nonce="${nonce}"`))).toEqual([]);
  }

  const { sectionKey } = (await onServer()).sections[0];
  const section = page.locator(`[id="section-${sectionKey}"]`);
  await page.goto('/offline');
  await expect(section).toBeVisible();

  await network.cut();
  await context.setOffline(true);
  await page.goto('/workspace/bids');
  await expect(page).toHaveURL(/\/offline$/);
  await section.fill('[Fictif] Méthode écrite sans réseau');
  await page.locator('#offline-comment').fill('[Fictif] Vu sur place');
  await page.locator('form:has(#offline-comment)').getByRole('button', { name: 'Ajouter' }).click();
  await expect(page.getByText('Hors connexion. 2 modifications en attente')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Hors connexion. 2 modifications en attente')).toBeVisible();
  await expect(section).toHaveValue('[Fictif] Méthode écrite sans réseau');

  await network.restore();
  await context.setOffline(false);
  await expect(page.locator('[data-sync=clean]')).toBeVisible({ timeout: 30_000 });
  const saved = await onServer();
  expect(saved.sections.find(item => item.sectionKey === sectionKey)!.body).toBe('[Fictif] Méthode écrite sans réseau');
  expect(saved.comments.filter(comment => comment.body === '[Fictif] Vu sur place')).toHaveLength(1);

  // The seed holds administrative documents: neither they nor any address may be on the device.
  for (const path of ['/workspace/vault', '/workspace/financial', '/offline']) { await page.goto(path); await page.waitForLoadState('networkidle'); }
  const device = await page.evaluate(async () => {
    const rows: unknown[] = [], cached: string[] = [];
    const wait = <T,>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    for (const { name } of await indexedDB.databases()) {
      const database = await wait(indexedDB.open(name!));
      for (const store of database.objectStoreNames) rows.push(...await wait(database.transaction(store).objectStore(store).getAll()));
      database.close();
    }
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) cached.push(new URL(request.url).pathname);
    return { text: JSON.stringify([rows, { ...localStorage }, { ...sessionStorage }]), cached, shell: await (await caches.match('/offline'))!.text() };
  });
  expect(device.text).toContain('Méthode écrite sans réseau');
  expect(device.text + device.shell).not.toMatch(/Quitus|CNSS|@e2e\.invalid/);
  expect(device.shell).not.toContain('Fictif');
  expect(device.cached.filter(path => path !== '/offline' && !path.startsWith('/_next/static/'))).toEqual([]);

  expect(problems).toEqual([]);
  await context.close();
  await network.cut();
});
