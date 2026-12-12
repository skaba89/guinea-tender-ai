/// <reference types="bun-types" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { dossierFixture } from '../../../scripts/dossier-fixture';
import { POST } from '../../app/api/documents/route';
import { saveBidSection, validateBidSection } from '../bid-sections';
import { createOffer } from '../financial-repository';
import { HttpError } from '../tenant-route';
import { TenantForbiddenError, withTenant } from '../tenant-scope';
import { depositDocument } from '../vault-repository';
import type { VaultConfig } from '../vault-keyring';
import { freezeInput, readPreparation, type DocumentRequest } from './prepare';
import { ProductionError } from './produce';
import { remarks } from './remarks';
import { reportWorkerAlive, WAIT_LIMIT_MS } from './worker-status';
import { changeDocumentJob, claimDocumentJob, enqueueDocument, expireDocumentOutputs, LEASE_MS, listDocumentJobs, openDocumentOutput, releaseDocumentJob, renewLease, runDocumentJob } from './queue';

let directory: string, db: PrismaClient, storage: VaultConfig, a: string, b: string, bid: string, foreignBid: string;
const status = (work: Promise<unknown>) => work.then(() => 200, error => error instanceof HttpError ? error.status : error instanceof TenantForbiddenError ? 403 : 500);
const output = { bytes: Buffer.from('produced'), name: 'Mémoire.pdf', mediaType: 'application/pdf', sha256: new Bun.CryptoHasher('sha256').update('produced').digest('hex') };
const letter = { signatoryName: 'A', signatoryRole: 'B', place: 'C', validityDays: null };
const ask = (changes: Partial<DocumentRequest> = {}): DocumentRequest => ({ companyId: a, bidDraftId: bid, kind: 'dossier_zip', offerId: null, pieceIds: [], letter, ...changes });
const enqueue = async () => (await enqueueDocument(db, 'member', a, 'letter_pdf', { ...dossierFixture(true), bid: { ...dossierFixture(true).bid, id: bid } })).id;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 't360-queue-'));
  const url = `file:${join(directory, 'test.db')}`;
  execFileSync('bun', ['x', 'prisma', 'db', 'push', '--skip-generate'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  db = new PrismaClient({ datasourceUrl: url });
  storage = { root: join(directory, 'files'), currentKeyId: 'k1', keys: new Map([['k1', randomBytes(32)]]) };
  for (const id of ['owner', 'approver', 'member', 'viewer', 'stranger']) await db.user.create({ data: { id, email: `${id}@example.invalid` } });
  a = (await db.company.create({ data: { legalName: 'A', country: 'GN', profileJson: '{}', memberships: { create: ['owner', 'approver', 'member', 'viewer'].map(role => ({ userId: role, role })) } } })).id;
  b = (await db.company.create({ data: { legalName: 'B', country: 'GN', profileJson: '{}', memberships: { create: { userId: 'stranger', role: 'owner' } } } })).id;
  const payload = { sourceId: 's', externalReference: 'REF-1', title: 'Avis', issuer: 'Acheteur', sourceUrl: 'https://example.invalid/a', country: 'GN', fetchedAt: '2026-12-01T00:00:00.000Z', publishedAt: null, deadlineAt: null, status: 'open', provenance: 'demo' };
  const observation = await db.tenderObservationVersion.create({ data: { identity: 'i', fingerprint: 'f', sourceId: 's', externalReference: 'REF-1', provenance: 'demo', payloadJson: JSON.stringify(payload), fetchedAt: new Date() } });
  bid = (await db.bidDraft.create({ data: { companyId: a, observationId: observation.id, title: 'Bid', createdBy: 'member' } })).id;
  foreignBid = (await db.bidDraft.create({ data: { companyId: b, observationId: observation.id, title: 'Foreign', createdBy: 'stranger' } })).id;
}, 60000);
afterAll(async () => { await db.$disconnect(); await rm(directory, { recursive: true, force: true }); });

test('the frozen content comes from the company, the bid and the permissions of the person', async () => {
  const tx = <T,>(work: Parameters<typeof withTenant<T>>[4]) => withTenant(db, 'owner', a, 'bid:approve', work);
  await tx(async t => { await saveBidSection(t, { companyId: a, bidDraftId: bid, sectionKey: 'methodology', body: 'Texte validé.', expectedVersion: 0, authorId: 'member', origin: 'manual' }); await validateBidSection(t, { companyId: a, bidDraftId: bid, sectionKey: 'methodology', expectedVersion: 1, reviewerId: 'owner', acceptUnverified: true }); });
  await tx(t => saveBidSection(t, { companyId: a, bidDraftId: bid, sectionKey: 'schedule', body: 'Texte en cours.', expectedVersion: 0, authorId: 'member', origin: 'manual' }));
  const offer = await createOffer(db, 'member', { companyId: a, title: 'Offre', currency: 'GNF', bidDraftId: bid, discountBasisPoints: 0, taxRuleIds: [], unitCosts: { l1: '918273645' }, lines: [{ id: 'l1', reference: '', designation: 'X', unit: 'u', quantity: '1', unitPriceMinor: '100', discountBasisPoints: 0 }] });
  const loose = await createOffer(db, 'member', { companyId: a, title: 'Autre', currency: 'GNF', bidDraftId: null, discountBasisPoints: 0, taxRuleIds: [], unitCosts: {}, lines: [{ id: 'l1', reference: '', designation: 'X', unit: 'u', quantity: '1', unitPriceMinor: '100', discountBasisPoints: 0 }] });
  const piece = await depositDocument(db, storage, 'member', { companyId: a, kind: 'rccm', label: 'RCCM', reference: null, reusable: true, issuedOn: null, expiresOn: '2020-01-01' }, { name: 'r.pdf', bytes: Buffer.from('%PDF-1.4\n%%EOF') });

  const input = await freezeInput(db, 'member', ask({ offerId: offer.id, pieceIds: [piece.id] }));
  expect(input.sections.map(section => [section.key, section.validated])).toEqual([['methodology', true]]);
  expect(input.leftOutSections).toEqual(['Planning']);
  expect(input.missingSections).toHaveLength(6);
  expect(input.pieces[0]).toMatchObject({ label: 'RCCM', validity: 'expired', version: 1 });
  expect(input.bid.approvedVersion).toBeNull();
  expect(JSON.stringify(input)).not.toContain('918273645');
  expect(await readPreparation(db, 'member', a, bid)).toMatchObject({ offers: [{ id: offer.id }], pieces: [{ id: piece.id, validity: 'expired', hasFile: true }] });
  // A piece recorded without its file is announced, and never asked for silently.
  const empty = await db.vaultDocument.create({ data: { companyId: a, kind: 'attestation_sociale', label: 'CNSS', createdBy: 'member' } });
  expect((await readPreparation(db, 'member', a, bid)).pieces.find(item => item.id === empty.id)).toMatchObject({ hasFile: false });
  await expect(freezeInput(db, 'member', ask({ pieceIds: [empty.id] }))).rejects.toMatchObject({ status: 409 });
  await db.vaultDocument.delete({ where: { id: empty.id } });

  await db.bidDraft.update({ where: { id: bid }, data: { stage: 'approved', version: 12 } });
  const approved = await freezeInput(db, 'member', ask()), alone = await freezeInput(db, 'member', ask({ kind: 'memoir_docx' }));
  expect(approved.bid).toMatchObject({ stage: 'approved', approvedVersion: 12 });
  // The approval did not look at the sections.
  // The dossier names it and leaves its text out; the memoir alone keeps it, marked.
  expect(approved).toMatchObject({ sections: [{ key: 'methodology' }], leftOutSections: ['Planning'] });
  expect(approved.missingSections).not.toContain('Planning');
  expect(JSON.stringify(approved)).not.toContain('Texte en cours');
  expect(alone.sections.find(section => section.key === 'schedule')).toMatchObject({ validated: false });
  const page = await readPreparation(db, 'member', a, bid);
  expect(page.sections.find(section => section.title === 'Méthodologie')).toMatchObject({ validated: true, unverified: ['Texte validé.'] });
  expect(remarks({ ...page, pieces: [] }, 'draft', letter).join()).toContain('non validées : Planning');
  await db.bidDraft.update({ where: { id: bid }, data: { stage: 'drafting' } });

  expect(await status(freezeInput(db, 'viewer', ask()))).toBe(403);
  expect(await status(freezeInput(db, 'stranger', ask()))).toBe(403);
  expect(await status(freezeInput(db, 'member', ask({ bidDraftId: foreignBid })))).toBe(404);
  expect(await status(freezeInput(db, 'stranger', ask({ companyId: b, bidDraftId: foreignBid, pieceIds: [piece.id] })))).toBe(409);
  expect(await status(freezeInput(db, 'member', ask({ offerId: loose.id })))).toBe(422);
  expect(await status(freezeInput(db, 'member', ask({ kind: 'compliance_pdf' })))).toBe(422);
});

test('the route refuses a foreign origin before reading anything, and no answer is cached', async () => {
  const previous = process.env.APP_ORIGIN; process.env.APP_ORIGIN = 'https://app.example.invalid';
  try {
    const send = (origin: string | null) => POST(new NextRequest('https://app.example.invalid/api/documents', { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify(ask()) }));
    for (const origin of [null, 'https://evil.example.invalid']) {
      const response = await send(origin);
      expect(response.status).toBe(403);
      expect(response.headers.get('cache-control')).toContain('no-store');
    }
    expect((await send('https://app.example.invalid')).status).toBe(401);
  } finally { if (previous === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previous; }
});

test('a job is produced once, sealed on disk and opened only by its company', async () => {
  const id = await enqueue();
  expect((await Promise.all([claimDocumentJob(db, 'w1'), claimDocumentJob(db, 'w2')])).filter(job => job?.id === id)).toHaveLength(1);
  const job = await db.documentJob.findUniqueOrThrow({ where: { id } }), owner = job.leaseOwner!;
  expect(await status(openDocumentOutput(db, storage, 'member', a, id))).toBe(409);
  expect(await runDocumentJob(db, storage, job, owner, async (_kind, _input, companyId, progress) => { expect(companyId).toBe(a); await progress(40); return output; })).toBe('ready');
  const opened = await openDocumentOutput(db, storage, 'approver', a, id);
  expect(opened.bytes.toString()).toBe('produced');
  expect(await status(openDocumentOutput(db, storage, 'viewer', a, id))).toBe(403);
  expect(await status(openDocumentOutput(db, storage, 'stranger', a, id))).toBe(403);
  expect(await status(openDocumentOutput(db, storage, 'stranger', b, id))).toBe(404);
  expect(await status(listDocumentJobs(db, 'viewer', a))).toBe(403);
  expect((await db.auditEvent.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } })).map(event => event.action)).toEqual(['document.requested', 'document.produced', 'document.downloaded']);

  const folder = join(storage.root, (await readdir(storage.root)).at(0)!), files = await readdir(folder);
  for (const file of files) { const bytes = await Bun.file(join(folder, file)).bytes(); expect(Buffer.from(bytes).includes('produced')).toBe(false); bytes[bytes.length - 1] ^= 1; await writeFile(join(folder, file), bytes); }
  expect(await status(openDocumentOutput(db, storage, 'member', a, id))).toBe(503);
});

test('a failure is explained, can be retried, and a cancelled job stops at its next step', async () => {
  const id = await enqueue(), first = (await claimDocumentJob(db, 'w1'))!;
  expect(await runDocumentJob(db, storage, first, 'w1', () => Promise.reject(new ProductionError('renderer_unavailable')))).toBe('renderer_unavailable');
  expect(await db.documentJob.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'failed', errorCode: 'renderer_unavailable', leaseOwner: null });
  expect(await status(changeDocumentJob(db, 'member', { companyId: a, jobId: id, action: 'cancel' }))).toBe(409);
  expect(await status(changeDocumentJob(db, 'viewer', { companyId: a, jobId: id, action: 'retry' }))).toBe(403);
  expect(await status(changeDocumentJob(db, 'stranger', { companyId: b, jobId: id, action: 'retry' }))).toBe(404);
  await changeDocumentJob(db, 'member', { companyId: a, jobId: id, action: 'retry' });
  const second = (await claimDocumentJob(db, 'w1'))!;
  let reached = false;
  expect(await runDocumentJob(db, storage, second, 'w1', async (_kind, _input, _company, progress) => {
    await changeDocumentJob(db, 'member', { companyId: a, jobId: id, action: 'cancel' });
    await progress(50); reached = true; return output;
  })).toBe('stopped');
  expect(reached).toBe(false);
  expect((await db.documentJob.findUniqueOrThrow({ where: { id } })).status).toBe('cancelled');
});

test('a lost worker is replaced, its late result is discarded, and repeated losses end the job', async () => {
  const id = await enqueue(), lost = (await claimDocumentJob(db, 'lost'))!;
  expect(await claimDocumentJob(db, 'other')).toBeNull();
  const later = (turn: number) => new Date(Date.now() + turn * (LEASE_MS + 1000));
  const taken = (await claimDocumentJob(db, 'other', later(1)))!;
  expect(taken).toMatchObject({ id, attempts: 2 });
  await expect(renewLease(db, id, 'lost', 60)).rejects.toThrow();
  expect(await runDocumentJob(db, storage, lost, 'lost', async () => output)).toBe('stopped');
  expect(await db.documentJob.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'running', leaseOwner: 'other', outputKey: null });
  expect((await claimDocumentJob(db, 'third', later(3)))!.attempts).toBe(3);
  expect(await claimDocumentJob(db, 'fourth', later(6))).toBeNull();
  expect(await db.documentJob.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'failed', errorCode: 'worker_lost' });
});

test('a stopping worker gives its job back, altered content is refused, and the queue is bounded', async () => {
  const id = await enqueue();
  await claimDocumentJob(db, 'w1');
  await releaseDocumentJob(db, id, 'w1');
  expect(await db.documentJob.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'queued', attempts: 0 });
  await db.documentJob.update({ where: { id }, data: { inputJson: JSON.stringify({ tampered: true }) } });
  expect(await runDocumentJob(db, storage, (await claimDocumentJob(db, 'w1'))!, 'w1', async () => output)).toBe('internal');
  for (let count = 0; count < 10; count += 1) await enqueue();
  expect(await status(enqueue())).toBe(429);
  await db.documentJob.updateMany({ where: { status: 'queued' }, data: { status: 'cancelled', finishedAt: new Date() } });
});

test('a long wait is explained: no worker, or a worker busy with something else', async () => {
  const root = join(directory, 'shared'), id = await enqueue(), later = (ms: number) => new Date(Date.now() + ms);
  const seen = async (now: Date) => { const list = await listDocumentJobs(db, 'member', a, root, now); return [list.delay, list.jobs.find(job => job.id === id)!.delayed]; };
  expect(await seen(new Date())).toEqual([null, false]);
  expect(await seen(later(WAIT_LIMIT_MS + 1000))).toEqual(['silent', true]);
  await reportWorkerAlive(root);
  // Asked more than a minute ago, while the worker has just given a sign of life.
  await db.documentJob.update({ where: { id }, data: { updatedAt: new Date(Date.now() - WAIT_LIMIT_MS - 1000) } });
  expect(await seen(new Date())).toEqual(['busy', true]);
  expect(await seen(later(WAIT_LIMIT_MS + 1000))).toEqual(['silent', true]);
  expect((await listDocumentJobs(db, 'stranger', b, root)).delay).toBeNull();

  // The worker died while producing: the request is not "in progress" for ever.
  await claimDocumentJob(db, 'w1');
  expect(await seen(later(LEASE_MS - 5000))).toEqual([null, false]);
  expect(await seen(later(LEASE_MS + 5000))).toEqual(['silent', true]);
  await changeDocumentJob(db, 'member', { companyId: a, jobId: id, action: 'cancel' });
  expect(await seen(later(LEASE_MS + 5000))).toEqual([null, false]);
  // A retry starts a new wait.
  await db.documentJob.update({ where: { id }, data: { updatedAt: new Date(0) } });
  await changeDocumentJob(db, 'member', { companyId: a, jobId: id, action: 'retry' });
  expect(await seen(new Date())).toEqual([null, false]);
  await changeDocumentJob(db, 'member', { companyId: a, jobId: id, action: 'cancel' });
});

test('produced files and their content are erased after the retention period', async () => {
  const id = await enqueue(), job = (await claimDocumentJob(db, 'w1'))!;
  await runDocumentJob(db, storage, job, 'w1', async () => output);
  expect(await expireDocumentOutputs(db, storage)).toBe(0);
  await expireDocumentOutputs(db, storage, new Date(Date.now() + 31 * 86_400_000));
  expect(await db.documentJob.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'expired', outputKey: null, inputJson: '{}' });
  expect(await status(openDocumentOutput(db, storage, 'member', a, id))).toBe(409);
});
