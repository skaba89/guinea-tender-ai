// Authenticated read load on a running, seeded REC. Sessions are created in the database:
// the sign-in form is limited to 5 attempts per account and is not what is measured.
//   E2E_DISPOSABLE_DATABASE=true DATABASE_URL=<web role> E2E_ACCOUNTS_FILE=... \
//     bun e2e/load.ts [--users 50] [--seconds 60] [--out result.json]
// Each virtual user repeats the requests of a cockpit visit, without any pause.
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, totalmem } from 'node:os';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { SESSION_COOKIE } from '../src/lib/session-http';
import { createAuthenticatedSession } from '../src/lib/session-repository';

if (process.env.E2E_DISPOSABLE_DATABASE !== 'true') throw Error('Refusing to run: set E2E_DISPOSABLE_DATABASE=true on a throwaway database');
const { values } = parseArgs({ options: { users: { type: 'string', default: '50' }, seconds: { type: 'string', default: '60' }, out: { type: 'string' } } });
const users = Number(values.users), seconds = Number(values.seconds), origin = process.env.E2E_BASE_URL ?? 'http://localhost:3302';
const { accounts, companies } = JSON.parse(readFileSync(process.env.E2E_ACCOUNTS_FILE!, 'utf8'));

const db = new PrismaClient();
const roles = ['owner', 'approver', 'member', 'viewer'];
const cookies: string[] = [];
for (let index = 0; index < users; index += 1) cookies.push(`${SESSION_COOKIE}=${(await createAuthenticatedSession(db, accounts[roles[index % roles.length]].userId)).token}`);
await db.$disconnect();

const paths = ['/workspace', ...['cockpit', 'opportunities', 'deadlines', 'usage', 'profile'].map(name => `/api/companies/${name}?companyId=${companies.main}`), `/api/bids/drafts?companyId=${companies.main}`];
const samples = new Map<string, number[]>(paths.map(path => [path, []]));
const errors: Record<string, number> = {};
const loads: number[] = [];
const sampler = setInterval(() => loads.push(loadavg()[0]), 5000);
const startedAt = Date.now(), end = startedAt + seconds * 1000;
await Promise.all(cookies.map(async (cookie, index) => {
  for (let turn = index; Date.now() < end; turn += 1) {
    const path = paths[turn % paths.length], start = performance.now();
    let outcome: string;
    try { const response = await fetch(origin + path, { headers: { cookie }, redirect: 'manual', signal: AbortSignal.timeout(30_000) }); await response.arrayBuffer(); outcome = String(response.status); } catch { outcome = 'network'; }
    samples.get(path)!.push(performance.now() - start);
    if (outcome !== '200') errors[`${path.split('?')[0]} ${outcome}`] = (errors[`${path.split('?')[0]} ${outcome}`] ?? 0) + 1;
  }
}));
clearInterval(sampler);
const elapsed = (Date.now() - startedAt) / 1000;

function summary(list: number[]) {
  const sorted = [...list].sort((a, b) => a - b), at = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? 0);
  return { requests: sorted.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
}
const all = summary([...samples.values()].flat()), failed = Object.values(errors).reduce((sum, count) => sum + count, 0);
const result = {
  date: new Date().toISOString(), commit: process.env.GITHUB_SHA ?? null, users, seconds: Math.round(elapsed),
  machine: { cpus: cpus().length, model: cpus()[0]?.model, memoryGb: Math.round(totalmem() / 2 ** 30), note: 'load generator, application and database share this machine', load1: loads.map(load => Number(load.toFixed(1))) },
  requestsPerSecond: Math.round(all.requests / elapsed), errorRate: failed / all.requests, errors,
  milliseconds: { all, ...Object.fromEntries([...samples].map(([path, list]) => [path.split('?')[0], summary(list)])) },
};
console.log(JSON.stringify(result, null, 2));
if (values.out) writeFileSync(values.out, JSON.stringify(result, null, 2) + '\n');
if (failed > 0) process.exitCode = 1;
