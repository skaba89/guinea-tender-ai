// Runs the document queue against PostgreSQL with the two restricted roles: the web
// role asks, the worker role produces. Same disposable database as test-rls-runtime.ts.
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { createCompanyForUser } from '../src/lib/company-repository';
import { changeDocumentJob, claimDocumentJob, enqueueDocument, openDocumentOutput, runDocumentJob } from '../src/lib/document-factory/queue';
import { produce } from '../src/lib/document-factory/produce';
import { withCompanyScope } from '../src/lib/tenant-scope';
import { dossierFixture, pieceBytes } from './dossier-fixture';

const { DATABASE_URL, WORKER_DATABASE_URL, ADMIN_DATABASE_URL, RLS_TEST_DISPOSABLE_DATABASE } = process.env;
if (RLS_TEST_DISPOSABLE_DATABASE !== 'true' || !DATABASE_URL || !WORKER_DATABASE_URL || !ADMIN_DATABASE_URL) throw Error('Refusing to run: set RLS_TEST_DISPOSABLE_DATABASE=true on a throwaway database');
const web = new PrismaClient(), worker = new PrismaClient({ datasourceUrl: WORKER_DATABASE_URL }), admin = new PrismaClient({ datasourceUrl: ADMIN_DATABASE_URL });
const storage = { root: mkdtempSync(join(tmpdir(), 't360-queue-')), currentKeyId: 'k1', keys: new Map([['k1', randomBytes(32)]]) };
let passed = 0;
function check(label: string, ok: boolean) { if (!ok) throw Error(`FAILED: ${label}`); passed += 1; console.log(`ok   ${label}`); }
const fails = (work: Promise<unknown>) => work.then(() => false, () => true);
const tools = { openPiece: async () => pieceBytes, progress: async () => undefined, renderPdf: async (html: string) => Buffer.from(`%PDF-${html}`) };

try {
  const stamp = Date.now(), [alice, bob] = await Promise.all(['a', 'b'].map(name => web.user.create({ data: { email: `queue-${name}-${stamp}@example.invalid` } })));
  const profile = { country: 'GN', sectors: ['IT'], skills: [], operatingCountries: ['GN'], references: [] };
  const a = await createCompanyForUser(web, alice.id, { ...profile, legalName: 'Synthetic A' }), b = await createCompanyForUser(web, bob.id, { ...profile, legalName: 'Synthetic B' });
  const observation = await admin.tenderObservationVersion.create({ data: { identity: `q-${stamp}`, fingerprint: 'f', sourceId: 's', externalReference: 'r', provenance: 'demo', payloadJson: '{}', fetchedAt: new Date() } });
  const bid = await withCompanyScope(web, a.id, tx => tx.bidDraft.create({ data: { companyId: a.id, observationId: observation.id, title: 'Synthetic', createdBy: alice.id } }));
  const fixture = dossierFixture(true), input = { ...fixture, bid: { ...fixture.bid, id: bid.id } };
  const ids = await Promise.all(Array.from({ length: 8 }, () => enqueueDocument(web, alice.id, a.id, 'letter_docx', input).then(job => job.id)));
  check('a person of another company cannot ask, list or act', await fails(enqueueDocument(web, bob.id, a.id, 'letter_docx', input)) && await fails(changeDocumentJob(web, bob.id, { companyId: b.id, jobId: ids[0], action: 'cancel' })));

  const claimed = (await Promise.all(Array.from({ length: 12 }, (_, index) => claimDocumentJob(worker, `w${index}`).then(job => job && { job, owner: `w${index}` })))).filter(item => item !== null);
  const own = claimed.filter(item => ids.includes(item.job.id));
  check('twelve workers at once: each of the eight jobs is taken exactly once', own.length === 8 && new Set(own.map(item => item.job.id)).size === 8);
  const results = await Promise.all(own.map(({ job, owner }) => runDocumentJob(worker, storage, job, owner, (kind, content) => produce(kind, content, tools))));
  check('the worker role produces every document', results.every(result => result === 'ready'));
  check('the company opens its document', (await openDocumentOutput(web, storage, alice.id, a.id, ids[0])).bytes.subarray(0, 2).toString() === 'PK');
  check('another company does not', await fails(openDocumentOutput(web, storage, bob.id, b.id, ids[0])) && await fails(openDocumentOutput(web, storage, bob.id, a.id, ids[0])));
  check('the worker role cannot read offers or internal costs', await fails(worker.financialOffer.findFirst()) && await fails(worker.financialOfferVersion.findFirst()));
  check('the worker role cannot change a bid, a section or a vault file', await fails(worker.bidDraft.updateMany({ data: { title: 'x' } })) && await fails(worker.bidSection.updateMany({ data: { body: 'x' } })) && await fails(worker.vaultDocumentVersion.updateMany({ data: { sha256: 'x' } })));
  console.log(`${passed} checks passed`);
} finally { await Promise.all([web, worker, admin].map(client => client.$disconnect())); rmSync(storage.root, { recursive: true, force: true }); }
