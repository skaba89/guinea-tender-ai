import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';

/**
 * Database for service tests. `bun test` uses a temporary SQLite file. With
 * RLS_TEST_DISPOSABLE_DATABASE=true and the three PostgreSQL URLs, the same tests
 * run as the restricted roles instead (db = web server, worker = background jobs,
 * admin = fixtures). The Prisma client must have been generated for that engine.
 */
export async function openTestDatabase() {
  if (process.env.RLS_TEST_DISPOSABLE_DATABASE === 'true') {
    const clients = ['DATABASE_URL', 'WORKER_DATABASE_URL', 'ADMIN_DATABASE_URL'].map(name => new PrismaClient({ datasourceUrl: process.env[name] }));
    const [db, worker, admin] = clients;
    return { db, worker, admin, close: async () => { await Promise.all(clients.map(client => client.$disconnect())); } };
  }
  const directory = await mkdtemp(join(tmpdir(), 't360-test-'));
  const url = `file:${join(directory, 'test.db')}`;
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  const db = new PrismaClient({ datasourceUrl: url });
  return { db, worker: db, admin: db, close: async () => { await db.$disconnect(); await rm(directory, { recursive: true, force: true }); } };
}

export async function createUser(admin: PrismaClient, name: string) {
  return admin.user.create({ data: { name, email: `${name.toLowerCase()}-${randomUUID()}@example.invalid` } });
}

export async function createCompany(admin: PrismaClient, members: Record<string, string>) {
  return admin.company.create({ data: {
    legalName: 'Entreprise de test', country: 'GN',
    profileJson: JSON.stringify({ legalName: 'Entreprise de test', country: 'GN', sectors: ['informatique'], skills: ['reseau'], operatingCountries: ['GN'], references: [] }),
    memberships: { create: Object.entries(members).map(([userId, role]) => ({ userId, role })) },
  } });
}

export async function createNotice(admin: PrismaClient, overrides: Record<string, unknown> = {}) {
  const reference = randomUUID(), fetchedAt = new Date();
  const payload = {
    sourceId: 'fixture', externalReference: reference, title: 'Fourniture informatique reseau', issuer: 'Acheteur de test', sourceUrl: 'https://example.invalid/avis',
    country: 'GN', fetchedAt: fetchedAt.toISOString(), publishedAt: null, deadlineAt: new Date(Date.now() + 20 * 86400000).toISOString(), status: 'open', provenance: 'verified_source', ...overrides,
  };
  return admin.tenderObservationVersion.create({ data: { identity: JSON.stringify([payload.sourceId, reference]), fingerprint: reference, sourceId: 'fixture', externalReference: reference, provenance: payload.provenance as string, payloadJson: JSON.stringify(payload), fetchedAt } });
}
