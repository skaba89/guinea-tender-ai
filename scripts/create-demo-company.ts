// Creates, once, a clearly fictitious company and its three accounts for a demonstration.
// Running it again only adds what is missing. Notices are NOT created: the ones on
// screen are the real notices collected from the publishers.
//
// Refuses a database that holds any other company or account.
//
//   DATABASE_URL=<web role> WORKER_DATABASE_URL=<worker role> MFA_ENCRYPTION_KEY_HEX=... \
//     bun scripts/create-demo-company.ts --accounts-dir /private/demo
//
// One file per new account (mode 0600) holds the password and the authenticator link.
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { createAccount } from '../src/lib/account-provisioning';
import { createCompanyForUser, listCompaniesForUser } from '../src/lib/company-repository';
import { withCompanyScope } from '../src/lib/tenant-scope';
import { authenticatorEnrollmentUri } from '../src/lib/totp-enrollment';

const demoCompanyName = 'Société de Démonstration SARL (fictive)';
const people = [
  { role: 'owner', name: 'Aïssatou (compte de démonstration)', email: 'proprietaire@demonstration.invalid' },
  { role: 'approver', name: 'Mamadou (compte de démonstration)', email: 'approbateur@demonstration.invalid' },
  { role: 'member', name: 'Fanta (compte de démonstration)', email: 'membre@demonstration.invalid' },
] as const;
const references = [
  { title: '[Fictif] Réseau local d’un siège administratif', text: 'Référence fictive de démonstration. Câblage, commutateurs et wifi pour un bâtiment administratif de 120 postes, avec formation des équipes informatiques et un an de maintenance.' },
  { title: '[Fictif] Logiciel de gestion des archives', text: 'Référence fictive de démonstration. Conception et déploiement d’un logiciel de gestion des archives, reprise de 40 000 fiches et formation de 25 agents.' },
  { title: '[Fictif] Méthode de conduite de projet', text: 'Contenu fictif de démonstration. Réunion de lancement, comité de suivi toutes les deux semaines, registre des risques et recette avec procès-verbal signé par le client.' },
];

const { values } = parseArgs({ options: { 'accounts-dir': { type: 'string' } } });
const env = z.object({
  accountsDir: z.string().min(1), webUrl: z.string().min(1), workerUrl: z.string().min(1), mfaKey: z.string().regex(/^[a-fA-F0-9]{64}$/),
}).parse({ accountsDir: values['accounts-dir'], webUrl: process.env.DATABASE_URL, workerUrl: process.env.WORKER_DATABASE_URL, mfaKey: process.env.MFA_ENCRYPTION_KEY_HEX });

const web = new PrismaClient({ datasourceUrl: env.webUrl });
const worker = new PrismaClient({ datasourceUrl: env.workerUrl });
try {
  // The web role only sees its own companies: the worker role is the one that can tell.
  const emails = people.map(person => person.email as string);
  const strangers = await worker.company.count({ where: { legalName: { not: demoCompanyName } } }) + await worker.user.count({ where: { email: { notIn: emails } } });
  if (strangers > 0) throw new Error('this database already holds other companies or accounts; nothing was changed');

  await mkdir(env.accountsDir, { recursive: true, mode: 0o700 });
  const userIds = new Map<string, string>();
  for (const person of people) {
    const existing = await web.user.findUnique({ where: { email: person.email }, select: { id: true } });
    if (existing) { userIds.set(person.role, existing.id); continue; }
    const password = randomBytes(15).toString('base64url');
    const userId = await web.$transaction(async tx => {
      const account = await createAccount(tx, { email: person.email, name: person.name, password, mfaKey: Buffer.from(env.mfaKey, 'hex') });
      // Inside the transaction: without its file, the account would be unusable.
      await writeFile(join(env.accountsDir, `${person.role}.txt`), `${person.email}\n${password}\n${authenticatorEnrollmentUri(account.totpSecret, person.email)}\n`, { flag: 'wx', mode: 0o600 });
      return account.userId;
    });
    userIds.set(person.role, userId);
    console.log(`Account created: ${person.email} (${person.role})`);
  }

  const ownerId = userIds.get('owner')!;
  const company = (await listCompaniesForUser(web, ownerId))[0] ?? await createCompanyForUser(web, ownerId, {
    legalName: demoCompanyName, country: 'GN', sectors: ['Informatique', 'Réseau', 'Logiciel', 'Équipement'],
    skills: ['Sécurité des systèmes', 'Maintenance', 'Formation', 'Assistance technique'], operatingCountries: ['GN'], references: [],
  });
  await withCompanyScope(web, company.id, async tx => {
    for (const person of people) {
      const key = { companyId: company.id, userId: userIds.get(person.role)! };
      await tx.companyMembership.upsert({ where: { companyId_userId: key }, create: { ...key, role: person.role }, update: {} });
    }
    const known = new Set((await tx.knowledgeContent.findMany({ where: { companyId: company.id }, select: { title: true } })).map(item => item.title));
    for (const reference of references.filter(item => !known.has(item.title))) {
      await tx.knowledgeContent.create({ data: { ...reference, companyId: company.id, approved: true, createdBy: userIds.get('member'), approvedBy: userIds.get('approver'), approvedAt: new Date() } });
    }
  });
  await worker.companySubscription.upsert({
    where: { companyId: company.id }, update: {},
    create: { companyId: company.id, plan: 'business', status: 'trial', validUntil: new Date(Date.now() + 30 * 86400000) },
  });
  console.log(`Demonstration company ready: ${company.legalName}`);
} catch (error) {
  // Prisma messages can contain the connection string: only our own messages are printed.
  console.error(`Demonstration data not created: ${error instanceof Error && error.constructor === Error ? error.message : 'internal error'}`);
  process.exitCode = 1;
} finally { await Promise.all([web.$disconnect(), worker.$disconnect()]); }
