// Keeps one page usable without a network: /offline and its static files.
// That page contains no user data, and is stored with its headers: its security policy
// and its scripts share one nonce. Nothing under /api, and no other page, is ever stored:
// company data stays in IndexedDB, under its own rules.
const CACHE = 'tender360-shell-v1';
const SHELL = '/offline';

async function refreshShell() {
  const response = await fetch(SHELL, { cache: 'no-store', credentials: 'omit' });
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  const assets = new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) || []);
  for (const chunk of html.match(/static\/chunks\/[^"'\\\s)<>]+/g) || []) assets.add(`/_next/${chunk}`);

  const cache = await caches.open(CACHE);
  await Promise.all([...assets].map(async path => {
    if (await cache.match(path)) return;
    const asset = await fetch(path);
    if (!asset.ok) throw new Error('Incomplete shell');
    await cache.put(path, asset);
  }));
  // The page goes last: it never refers to a file that is not there.
  await cache.put(SHELL, response);
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path !== SHELL && !assets.has(path)) await cache.delete(request);
  }
}

self.addEventListener('install', event => {
  event.waitUntil(refreshShell().then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('tender360-shell-') && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data === 'refresh-shell') event.waitUntil(refreshShell().catch(() => undefined));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && (url.pathname === SHELL || url.pathname.startsWith('/workspace'))) {
    event.respondWith(fetch(request).catch(async () => {
      if (url.pathname !== SHELL) return Response.redirect(SHELL, 302);
      return (await caches.match(SHELL)) || Response.error();
    }));
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(caches.match(request, { ignoreSearch: true }).then(cached => cached || fetch(request)));
  }
});
