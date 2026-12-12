// Fills a DISPOSABLE, migrated PostgreSQL database with clearly fictitious data for the
// browser tests, the load test and the screenshots. Writes the generated accounts
// (password and TOTP secret) to E2E_ACCOUNTS_FILE, outside the repository.
//   E2E_DISPOSABLE_DATABASE=true DATABASE_URL=<web role> WORKER_DATABASE_URL=<worker role> \
//   MFA_ENCRYPTION_KEY_HEX=... E2E_ACCOUNTS_FILE=/tmp/x/accounts.json bun e2e/seed.ts [--notices 2000]
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { createAccount } from '../src/lib/account-provisioning';
import { createCompanyForUser } from '../src/lib/company-repository';
import { storeTenderObservation } from '../src/lib/observation-repository';
import { withCompanyScope } from '../src/lib/tenant-scope';

const env = (name: string) => { const value = process.env[name]; if (!value) throw Error(`${name} required`); return value; };
if (process.env.E2E_DISPOSABLE_DATABASE !== 'true') throw Error('Refusing to run: set E2E_DISPOSABLE_DATABASE=true on a throwaway database');
const { values } = parseArgs({ options: { notices: { type: 'string', default: '12' } } });
const mfaKey = Buffer.from(env('MFA_ENCRYPTION_KEY_HEX'), 'hex');
const web = new PrismaClient({ datasourceUrl: env('DATABASE_URL') });
const worker = new PrismaClient({ datasourceUrl: env('WORKER_DATABASE_URL') });
const DAY = 86400000;

const people = [
  { key: 'owner', name: 'Aïssatou Fictive', email: 'proprietaire@e2e.invalid' },
  { key: 'approver', name: 'Mamadou Fictif', email: 'approbateur@e2e.invalid' },
  { key: 'member', name: 'Fanta Fictive', email: 'membre@e2e.invalid' },
  { key: 'viewer', name: 'Ibrahima Fictif', email: 'lecteur@e2e.invalid' },
  { key: 'other', name: 'Mariama Fictive', email: 'autre@e2e.invalid' },
  { key: 'newcomer', name: 'Sekou Fictif', email: 'nouveau@e2e.invalid' },
  // Changes their password: no other test signs in with this account.
  { key: 'changer', name: 'Oumou Fictive', email: 'compte@e2e.invalid' },
] as const;

const subjects = [
  'Travaux de réhabilitation du réseau informatique d’un ministère', 'Fourniture de matériel informatique pour des écoles rurales',
  'Audit de sécurité des systèmes d’information', 'Construction d’un centre de santé préfectoral',
  'Maintenance de logiciels de gestion hospitalière', 'Étude de faisabilité d’un pont routier',
  'Formation des agents aux outils numériques', 'Installation de panneaux solaires dans des lycées',
  'Développement d’un logiciel de gestion des archives', 'Fourniture de véhicules de service',
  'Déploiement d’un réseau de fibre optique', 'Entretien des espaces verts municipaux',
];

const profile = {
  country: 'GN', sectors: ['Informatique', 'Réseau', 'Logiciel'], skills: ['Sécurité des systèmes', 'Maintenance', 'Formation'],
  operatingCountries: ['GN', 'SN'], references: [],
};

try {
  const accounts: Record<string, { email: string; password: string; totpSecretHex: string; userId: string }> = {};
  for (const person of people) {
    const password = randomBytes(18).toString('base64url');
    const { userId, totpSecret } = await web.$transaction(tx => createAccount(tx, { email: person.email, name: person.name, password, mfaKey }));
    accounts[person.key] = { email: person.email, password, totpSecretHex: totpSecret.toString('hex'), userId };
  }

  const company = await createCompanyForUser(web, accounts.owner.userId, { ...profile, legalName: 'Société Fictive Alpha SARL' });
  const second = await createCompanyForUser(web, accounts.owner.userId, { ...profile, legalName: 'Société Fictive Gamma SA' });
  const other = await createCompanyForUser(web, accounts.other.userId, { ...profile, legalName: 'Société Fictive Bêta SARL' });
  await withCompanyScope(web, company.id, tx => tx.companyMembership.createMany({ data: (['approver', 'member', 'viewer'] as const).map(role => ({ companyId: company.id, userId: accounts[role].userId, role })) }));
  await withCompanyScope(web, second.id, tx => tx.companyMembership.create({ data: { companyId: second.id, userId: accounts.changer.userId, role: 'member' } }));

  const now = new Date(), observations: string[] = [];
  for (let index = 0; index < Number(values.notices); index += 1) {
    const row = await storeTenderObservation(worker, {
      sourceId: 'Source fictive', externalReference: `FICTIF-${String(index + 1).padStart(4, '0')}`,
      title: `[Fictif] ${subjects[index % subjects.length]}`, issuer: 'Acheteur fictif', sourceUrl: `https://example.invalid/avis/${index + 1}`,
      country: index % 5 === 4 ? 'SN' : 'GN', fetchedAt: now.toISOString(), publishedAt: new Date(now.getTime() - 5 * DAY).toISOString(),
      deadlineAt: new Date(now.getTime() + (3 + (index * 4) % 40) * DAY).toISOString(), status: 'open', provenance: 'verified_source',
    });
    if (observations.length < 12) observations.push(row.id);
  }
  // The load test runs against the plan limits too: both companies have an active plan.
  for (const companyId of [company.id, other.id]) await worker.companySubscription.create({ data: { companyId, plan: 'enterprise', status: 'active', validUntil: new Date(now.getTime() + 60 * DAY) } });

  const day = (offset: number) => new Date(now.getTime() + offset * DAY).toISOString().slice(0, 10);
  await withCompanyScope(web, company.id, async tx => {
    const draft = (title: string, stage: string, observationId: string, createdBy: string, internalDueOn?: string) => tx.bidDraft.create({ data: { companyId: company.id, title: `[Fictif] ${title}`, stage, observationId, createdBy, internalDueOn } });
    const network = await draft('Réseau informatique du ministère, lot 1', 'drafting', observations[0], accounts.member.userId, day(4));
    await draft('Audit de sécurité des systèmes d’information', 'in_review', observations[2], accounts.member.userId);
    await draft('Logiciel de gestion des archives', 'approved', observations[8], accounts.member.userId);
    await tx.bidTask.createMany({ data: [
      { companyId: company.id, bidDraftId: network.id, title: '[Fictif] Réunir les attestations fiscales', assigneeId: accounts.owner.userId, dueOn: day(-2), createdBy: accounts.owner.userId },
      { companyId: company.id, bidDraftId: network.id, title: '[Fictif] Relire le planning', assigneeId: accounts.member.userId, dueOn: day(5), createdBy: accounts.owner.userId },
    ] });
    await tx.vaultDocument.createMany({ data: [
      { companyId: company.id, kind: 'attestation_fiscale', label: '[Fictif] Quitus fiscal', issuedOn: day(-200), expiresOn: day(-3), createdBy: accounts.owner.userId },
      { companyId: company.id, kind: 'attestation_sociale', label: '[Fictif] Attestation CNSS', issuedOn: day(-60), expiresOn: day(20), createdBy: accounts.owner.userId },
    ] });
  });
  await withCompanyScope(web, other.id, tx => tx.bidDraft.create({ data: { companyId: other.id, title: '[Fictif] Dossier confidentiel de Bêta', observationId: observations[1], createdBy: accounts.other.userId } }));

  await writeFile(env('E2E_ACCOUNTS_FILE'), JSON.stringify({ accounts, companies: { main: company.id, second: second.id, other: other.id } }, null, 2), { mode: 0o600 });
  console.log(`Seeded ${people.length} accounts, 3 companies, ${values.notices} fictitious notices.`);
} finally { await Promise.all([web.$disconnect(), worker.$disconnect()]); }
