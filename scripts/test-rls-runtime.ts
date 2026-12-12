// Runs the real application code against PostgreSQL as the restricted web role.
// Needs a DISPOSABLE migrated database: ADMIN_DATABASE_URL (owner) and
// DATABASE_URL (login role member of tender360_app), WORKER_DATABASE_URL likewise.
import { PrismaClient } from '@prisma/client';
import { createCompanyForUser, listCompaniesForUser } from '../src/lib/company-repository';
import { authorizeCompany } from '../src/lib/company-authorization';
import { reserveCompanyUsage } from '../src/lib/usage-reservation';
import { listBidDrafts } from '../src/lib/bid-repository';
import { searchApprovedKnowledge } from '../src/lib/knowledge-search';
import { recordAudit } from '../src/lib/audit-log';
import { TenantForbiddenError, withCompanyScope, withTenant } from '../src/lib/tenant-scope';

const url = (name: string) => { const value = process.env[name]; if (!value) throw Error(`${name} required`); return value; };
if (process.env.RLS_TEST_DISPOSABLE_DATABASE !== 'true') throw Error('Refusing to run: set RLS_TEST_DISPOSABLE_DATABASE=true on a throwaway database');
const admin = new PrismaClient({ datasourceUrl: url('ADMIN_DATABASE_URL') });
const app = new PrismaClient({ datasourceUrl: url('DATABASE_URL') });
const worker = new PrismaClient({ datasourceUrl: url('WORKER_DATABASE_URL') });
let passed = 0;
function check(label: string, ok: boolean) { if (!ok) throw Error(`FAILED: ${label}`); passed += 1; console.log(`ok   ${label}`); }
async function refused(label: string, work: () => Promise<unknown>) {
  let failed = false;
  try { await work(); } catch { failed = true; }
  check(label, failed);
}

try {
  const role = await app.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean; owns: bigint }[]>`
    SELECT rolsuper, rolbypassrls, (SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tableowner=current_user) AS owns FROM pg_roles WHERE rolname=current_user`;
  check('web role is neither superuser, nor BYPASSRLS, nor table owner', !role[0].rolsuper && !role[0].rolbypassrls && Number(role[0].owns) === 0);

  // Catalogue check: a future table with a companyId column cannot be forgotten.
  const uncovered = await admin.$queryRaw<{ relname: string }[]>`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)
      AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='companyId' AND NOT a.attisdropped)`;
  check(`every table with companyId has forced RLS ${uncovered.map(t => t.relname).join()}`, uncovered.length === 0);

  const alice = await app.user.create({ data: { email: `alice-${Date.now()}@example.invalid` } });
  const bob = await app.user.create({ data: { email: `bob-${Date.now()}@example.invalid` } });
  const profile = { country: 'GN', sectors: ['IT'], skills: [], operatingCountries: ['GN'], references: [] };
  const a = await createCompanyForUser(app, alice.id, { ...profile, legalName: 'A' });
  const b = await createCompanyForUser(app, bob.id, { ...profile, legalName: 'B' });
  check('each user lists only their company', (await listCompaniesForUser(app, alice.id)).map(c => c.id).join() === a.id && (await listCompaniesForUser(app, bob.id)).map(c => c.id).join() === b.id);
  check('membership is resolved under RLS', await authorizeCompany(app, alice.id, a.id, 'bid:write') && !await authorizeCompany(app, alice.id, b.id, 'company:read'));

  for (const company of [a, b]) {
    await withCompanyScope(app, company.id, tx => tx.knowledgeContent.create({ data: { companyId: company.id, title: 'Reference reseau', text: `reseau ${company.legalName}`, approved: true } }));
    await withCompanyScope(app, company.id, tx => tx.vaultDocument.create({ data: { companyId: company.id, kind: 'nif', label: 'NIF', createdBy: 'x' } }));
  }
  check('a query outside any scope returns nothing', await app.knowledgeContent.count() === 0 && await app.vaultDocument.count() === 0 && await app.company.count() === 0);
  check('a query WITHOUT a company filter returns one company only', (await withCompanyScope(app, a.id, tx => tx.vaultDocument.findMany())).every(row => row.companyId === a.id));
  check('search stays in its company', (await searchApprovedKnowledge(app, a.id, 'reseau', 10)).every(m => m.item.text === 'reseau A'));
  check('drafts are readable through the repository', (await listBidDrafts(app, alice.id, a.id)).length === 0);
  check('the scope does not survive its transaction', await app.vaultDocument.count() === 0);

  await refused('withTenant refuses a foreign company', () => withTenant(app, alice.id, b.id, 'company:read', async () => 1));
  try { await withTenant(app, alice.id, b.id, 'company:read', async () => 1); } catch (error) { check('the refusal is a TenantForbiddenError', error instanceof TenantForbiddenError); }
  await refused('writing a row for another company is refused', () => withCompanyScope(app, a.id, tx => tx.vaultDocument.create({ data: { companyId: b.id, kind: 'nif', label: 'x', createdBy: 'x' } })));
  check('updating another company changes nothing', (await withCompanyScope(app, a.id, tx => tx.vaultDocument.updateMany({ where: { companyId: b.id }, data: { label: 'stolen' } }))).count === 0);

  await withTenant(app, alice.id, a.id, 'bid:write', tx => recordAudit(tx, { companyId: a.id, actorId: alice.id, entityType: 'company', entityId: a.id, action: 'test.recorded' }));
  await refused('the audit trail cannot be rewritten', () => withCompanyScope(app, a.id, tx => tx.auditEvent.updateMany({ data: { action: 'x' } })));
  await refused('the audit trail cannot be deleted', () => withCompanyScope(app, a.id, tx => tx.auditEvent.deleteMany()));

  await refused('the web role cannot activate a subscription', () => withCompanyScope(app, a.id, tx => tx.companySubscription.create({ data: { companyId: a.id, plan: 'business', status: 'active', validUntil: new Date(Date.now() + 1e9) } })));
  await worker.companySubscription.create({ data: { companyId: a.id, plan: 'starter', status: 'active', validUntil: new Date(Date.now() + 1e9) } });
  check('quota: active company reserves, the other is refused', (await reserveCompanyUsage(app, a.id, 'monthlyExports')).allowed && !(await reserveCompanyUsage(app, b.id, 'monthlyExports')).allowed);
  const burst = await Promise.allSettled(Array.from({ length: 20 }, () => reserveCompanyUsage(app, a.id, 'monthlyExports')));
  const granted = burst.filter(r => r.status === 'fulfilled' && r.value.allowed).length;
  const used = (await withCompanyScope(app, a.id, tx => tx.companyUsage.findFirstOrThrow())).count;
  check(`20 parallel reservations use exactly the 9 remaining (granted ${granted}, counted ${used})`, granted === 9 && used === 10);

  const event = { provider: 'sandbox', eventId: `e-${Date.now()}`, fingerprint: 'f', providerReference: 'r', currency: 'GNF', amountMinor: BigInt(1), providerStatus: 'succeeded' };
  await app.paymentEvent.create({ data: event });
  await refused('the web role cannot insert an already matched payment', () => app.paymentEvent.create({ data: { ...event, eventId: 'forged', outcome: 'matched', companyId: a.id } }));
  await refused('the web role cannot change a payment event', () => app.paymentEvent.updateMany({ data: { outcome: 'matched' } }));
  await refused('the web role cannot write public notices', () => app.tenderObservationVersion.deleteMany());
  await refused('the worker cannot read approved knowledge', () => worker.knowledgeContent.count());
  await refused('the worker cannot read password hashes', () => worker.passwordCredential.count());
  console.log(`${passed} checks passed`);
} finally { await Promise.all([admin, app, worker].map(client => client.$disconnect())); }
