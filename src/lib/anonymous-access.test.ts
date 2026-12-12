/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Glob } from 'bun';
import { join } from 'node:path';
import { NextRequest } from 'next/server';

// Every API route of the application is called without a session. A new route is
// covered as soon as its file exists. Only list a route here if it must be public.
const publicRoutes = new Set(['health', 'ready', 'auth/login', 'auth/logout']);
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const apiDir = join(import.meta.dir, '../app/api');
const routes = [...new Glob('**/route.ts').scanSync(apiDir)].map(file => file.replace(/\/?route\.ts$/, '')).sort();
const origin = 'https://example.invalid';
const previous = process.env.APP_ORIGIN;
beforeAll(() => { process.env.APP_ORIGIN = origin; });
afterAll(() => { if (previous === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previous; });

test('the former public demonstration routes are gone', () => {
  for (const name of ['seed', 'stats', 'alerts', 'tenders', 'veille', 'regions', 'categories', 'analyse', 'analyses']) {
    expect(routes.filter(route => route === name || route.startsWith(`${name}/`))).toEqual([]);
  }
});

for (const route of routes.filter(name => !publicRoutes.has(name))) {
  test(`/api/${route} refuses a request without a session`, async () => {
    const handlers = await import(join(apiDir, route, 'route.ts'));
    const exported = methods.filter(method => typeof handlers[method] === 'function');
    expect(exported.length).toBeGreaterThan(0);
    for (const method of exported) {
      const request = new NextRequest(`${origin}/api/${route}?companyId=A`, {
        method, headers: { origin, 'content-type': 'application/json' }, ...(method === 'GET' ? {} : { body: '{}' }),
      });
      const response: Response = await handlers[method](request, { params: Promise.resolve({ id: 'unknown' }) });
      // 503: a feature that is switched off answers before looking at the session.
      expect([401, 403, 503]).toContain(response.status);
    }
  });
}
