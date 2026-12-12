/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { NextRequest } from 'next/server';
import { boundedPage, legacyDemoWritesAllowed } from './legacy-demo-write-gate';
import { POST as createTender } from '../app/api/tenders/route';
import { DELETE as deleteTender, PATCH as patchTender, PUT as putTender } from '../app/api/tenders/[id]/route';
import { PATCH as patchAlert } from '../app/api/alerts/[id]/route';

const call = (method: string) => new NextRequest('https://app.example.invalid/api/x', {
  method, headers: { 'content-type': 'application/json' }, body: method === 'DELETE' ? undefined : '{"title":"x","isRead":true}',
});
const context = { params: Promise.resolve({ id: 'any' }) };

test('anonymous callers cannot create, change or delete legacy rows', async () => {
  const answers = await Promise.all([
    createTender(call('POST')),
    putTender(call('PUT'), context),
    patchTender(call('PATCH'), context),
    deleteTender(call('DELETE'), context),
    patchAlert(call('PATCH'), context),
  ]);
  expect(answers.map(answer => answer.status)).toEqual([403, 403, 403, 403, 403]);
});

test('the gate needs both a development server and an explicit opt-in', () => {
  expect(legacyDemoWritesAllowed({ NODE_ENV: 'production', ENABLE_LEGACY_DEMO_WRITES: 'true' })).toBe(false);
  expect(legacyDemoWritesAllowed({ NODE_ENV: 'development' })).toBe(false);
  expect(legacyDemoWritesAllowed({ NODE_ENV: 'development', ENABLE_LEGACY_DEMO_WRITES: 'true' })).toBe(true);
});

test('pagination is clamped and rejects malformed values', () => {
  expect(boundedPage('999999', 20, 100)).toBe(100);
  expect(boundedPage('-5', 20, 100)).toBe(20);
  expect(boundedPage('abc', 20, 100)).toBe(20);
  expect(boundedPage(null, 20, 100)).toBe(20);
  expect(boundedPage('7', 20, 100)).toBe(7);
});
