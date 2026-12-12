import { createHash, randomUUID } from 'node:crypto';
import { isAbsolute } from 'node:path';
import type { DocumentJob, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { recordAudit } from '../audit-log';
import { HttpError } from '../tenant-route';
import { withTenant } from '../tenant-scope';
import { loadVaultFile, removeVaultFile, storeVaultFile } from '../vault-file-storage';
import { vaultKey, type VaultConfig } from '../vault-keyring';
import { factoryInputSchema, type FactoryInput } from './input';
import { OUTPUT_RETENTION_DAYS, type DocumentKind } from './kinds';
import { ProductionError } from './produce';
import { isDelayed, serviceDelay } from './worker-status';

export const LEASE_MS = 3 * 60_000;
const MAX_ATTEMPTS = 3, MAX_ACTIVE_JOBS = 10;
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

/** Produced files are sealed with the vault keys, in their own directory. */
export function factoryStorage(vault: VaultConfig, root = process.env.DOCUMENT_FACTORY_ROOT): VaultConfig | null {
  return root && isAbsolute(root) ? { ...vault, root } : null;
}

const summary = { id: true, kind: true, status: true, progress: true, bidDraftId: true, outputName: true, outputBytes: true, outputSha256: true, errorCode: true, createdAt: true, finishedAt: true } as const;

// --- Asked by a person, through the web application ---

export async function enqueueDocument(db: PrismaClient, userId: string, companyId: string, kind: DocumentKind, input: FactoryInput) {
  const inputJson = JSON.stringify(input);
  return withTenant(db, userId, companyId, 'bid:write', async tx => {
    if (await tx.documentJob.count({ where: { companyId, status: { in: ['queued', 'running'] } } }) >= MAX_ACTIVE_JOBS) throw new HttpError(429, 'Trop de documents sont déjà en cours de production. Attendez qu’ils se terminent.');
    const job = await tx.documentJob.create({ data: { companyId, bidDraftId: input.bid.id, kind, inputJson, inputSha256: sha256(inputJson), createdBy: userId }, select: summary });
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'document_job', entityId: job.id, action: 'document.requested', details: { kind, bidDraftId: input.bid.id, bidVersion: input.bid.version, pieces: input.pieces.length, offerVersion: input.schedule?.version ?? null } });
    return job;
  });
}

export async function listDocumentJobs(db: PrismaClient, userId: string, companyId: string, root = process.env.DOCUMENT_FACTORY_ROOT, now = new Date()) {
  const { jobs, bids } = await withTenant(db, userId, companyId, 'bid:write', async tx => ({
    jobs: await tx.documentJob.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, take: 50, select: { ...summary, updatedAt: true, leaseExpiresAt: true, bidDraft: { select: { title: true } } } }),
    bids: await tx.bidDraft.findMany({ where: { companyId, stage: { not: 'archived' } }, orderBy: { updatedAt: 'desc' }, take: 100, select: { id: true, title: true, stage: true } }),
  }));
  return { bids, jobs: jobs.map(({ updatedAt, leaseExpiresAt, ...job }) => ({ ...job, delayed: isDelayed({ status: job.status, updatedAt, leaseExpiresAt }, now) })), delay: await serviceDelay(jobs, root, now) };
}

export const jobActionSchema = z.object({ companyId: z.string().min(1).max(200), jobId: z.string().min(1).max(200), action: z.enum(['cancel', 'retry']) }).strict();

/** A retry produces the same frozen content again; newer content needs a new request. */
export async function changeDocumentJob(db: PrismaClient, userId: string, { companyId, jobId, action }: z.infer<typeof jobActionSchema>) {
  return withTenant(db, userId, companyId, 'bid:write', async tx => {
    const from = action === 'cancel' ? ['queued', 'running'] : ['failed', 'cancelled'];
    const data = action === 'cancel'
      ? { status: 'cancelled', leaseOwner: null, leaseExpiresAt: null, finishedAt: new Date() }
      : { status: 'queued', progress: 0, attempts: 0, errorCode: null, finishedAt: null };
    const changed = await tx.documentJob.updateMany({ where: { id: jobId, companyId, status: { in: from } }, data });
    if (changed.count !== 1) {
      if (!await tx.documentJob.count({ where: { id: jobId, companyId } })) throw new HttpError(404, 'Document introuvable.');
      throw new HttpError(409, 'L’état de ce document a changé. Rechargez la liste.');
    }
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'document_job', entityId: jobId, action: action === 'cancel' ? 'document.cancelled' : 'document.retried' });
    return { id: jobId };
  });
}

export async function openDocumentOutput(db: PrismaClient, storage: VaultConfig, userId: string, companyId: string, jobId: string) {
  const job = await withTenant(db, userId, companyId, 'bid:write', tx => tx.documentJob.findFirst({ where: { id: jobId, companyId } }));
  if (!job) throw new HttpError(404, 'Document introuvable.');
  if (job.status !== 'ready' || !job.outputKey) throw new HttpError(409, 'Ce document n’est pas disponible.');
  const bytes = await loadVaultFile(storage.root, companyId, job.outputKey, vaultKey(storage, keyOf(job.outputKey))).catch(() => null);
  if (!bytes || sha256(bytes) !== job.outputSha256) throw new HttpError(503, 'Le fichier produit ne peut pas être ouvert : son intégrité n’est pas garantie. Faites une nouvelle demande.');
  await withTenant(db, userId, companyId, 'bid:write', tx => recordAudit(tx, { companyId, actorId: userId, entityType: 'document_job', entityId: job.id, action: 'document.downloaded', details: { kind: job.kind, sha256: job.outputSha256 } }));
  return { bytes, name: job.outputName!, mediaType: job.mediaType! };
}

// --- Run by the worker, with WORKER_DATABASE_URL: one queue for all companies ---

const objectId = (jobId: string, keyId: string) => `${jobId}.${randomUUID()}.${keyId}`;
const keyOf = (outputKey: string) => outputKey.slice(outputKey.lastIndexOf('.') + 1);

/**
 * Takes the oldest waiting job, or one whose worker stopped renewing its lease. The
 * conditional update names the exact state that was read, so two workers never hold the same job.
 */
export async function claimDocumentJob(db: PrismaClient, owner: string, now = new Date()): Promise<DocumentJob | null> {
  for (;;) {
    const job = await db.documentJob.findFirst({ where: { OR: [{ status: 'queued' }, { status: 'running', leaseExpiresAt: { lt: now } }] }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    if (!job) return null;
    const where = { id: job.id, status: job.status, attempts: job.attempts, leaseOwner: job.leaseOwner, leaseExpiresAt: job.leaseExpiresAt };
    if (job.attempts >= MAX_ATTEMPTS) {
      await db.documentJob.updateMany({ where, data: { status: 'failed', errorCode: 'worker_lost', leaseOwner: null, leaseExpiresAt: null, finishedAt: now } });
      continue;
    }
    const lease = { status: 'running', leaseOwner: owner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), attempts: job.attempts + 1, progress: 0, errorCode: null };
    if ((await db.documentJob.updateMany({ where, data: lease })).count === 1) return { ...job, ...lease };
  }
}

/** Thrown when the job no longer belongs to this worker: cancelled by a person, or taken over. */
export class LeaseLostError extends Error {}

/** Reads the state back from the database: a cancelled job stops at the next step. */
export async function renewLease(db: PrismaClient, jobId: string, owner: string, progress?: number) {
  const renewed = await db.documentJob.updateMany({ where: { id: jobId, status: 'running', leaseOwner: owner }, data: { leaseExpiresAt: new Date(Date.now() + LEASE_MS), ...(progress === undefined ? {} : { progress }) } });
  if (renewed.count !== 1) throw new LeaseLostError();
}

type Output = { bytes: Buffer; name: string; mediaType: string; sha256: string };
type Work = (kind: DocumentKind, input: FactoryInput, companyId: string, progress: (percent: number) => Promise<void>) => Promise<Output>;

/** Returns the final state, for the worker's log. */
export async function runDocumentJob(db: PrismaClient, storage: VaultConfig, job: DocumentJob, owner: string, work: Work): Promise<string> {
  const { id, companyId } = job, mine = { id, status: 'running', leaseOwner: owner }, closed = { leaseOwner: null, leaseExpiresAt: null };
  const heartbeat = setInterval(() => void renewLease(db, id, owner).catch(() => undefined), LEASE_MS / 3);
  let stored: string | null = null;
  try {
    if (sha256(job.inputJson) !== job.inputSha256) throw new ProductionError('internal');
    const output = await work(job.kind as DocumentKind, factoryInputSchema.parse(JSON.parse(job.inputJson)), companyId, percent => renewLease(db, id, owner, percent));
    const outputKey = objectId(id, storage.currentKeyId);
    await storeVaultFile(storage.root, companyId, outputKey, output.bytes, vaultKey(storage, storage.currentKeyId)).catch(() => { throw new ProductionError(output.bytes.length > 60 * 1024 * 1024 ? 'too_large' : 'internal'); });
    stored = outputKey;
    await db.$transaction(async tx => {
      const done = await tx.documentJob.updateMany({ where: mine, data: { status: 'ready', progress: 100, outputKey, outputName: output.name, mediaType: output.mediaType, outputSha256: output.sha256, outputBytes: output.bytes.length, finishedAt: new Date(), ...closed } });
      if (done.count !== 1) throw new LeaseLostError();
      await recordAudit(tx, { companyId, actorId: 'system.document_worker', entityType: 'document_job', entityId: id, action: 'document.produced', details: { kind: job.kind, sha256: output.sha256, bytes: output.bytes.length } });
    });
    return 'ready';
  } catch (error) {
    if (stored) await removeVaultFile(storage.root, companyId, stored).catch(() => undefined);
    if (error instanceof LeaseLostError) return 'stopped';
    const errorCode = error instanceof ProductionError ? error.code : 'internal';
    await db.documentJob.updateMany({ where: mine, data: { status: 'failed', errorCode, finishedAt: new Date(), ...closed } });
    return errorCode;
  } finally { clearInterval(heartbeat); }
}

/** A worker asked to stop gives its job back at once instead of letting the lease run out. */
export const releaseDocumentJob = (db: PrismaClient, jobId: string, owner: string) =>
  db.documentJob.updateMany({ where: { id: jobId, status: 'running', leaseOwner: owner }, data: { status: 'queued', progress: 0, attempts: { decrement: 1 }, leaseOwner: null, leaseExpiresAt: null } });

/** Produced files and their frozen content are copies: they are erased after the retention period. */
export async function expireDocumentOutputs(db: PrismaClient, storage: VaultConfig, now = new Date()) {
  const limit = new Date(now.getTime() - OUTPUT_RETENTION_DAYS * 86_400_000);
  const jobs = await db.documentJob.findMany({ where: { status: { in: ['ready', 'failed', 'cancelled'] }, finishedAt: { lt: limit } }, take: 200, select: { id: true, companyId: true, outputKey: true } });
  for (const job of jobs) {
    if (job.outputKey) await removeVaultFile(storage.root, job.companyId, job.outputKey).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await db.documentJob.updateMany({ where: { id: job.id, finishedAt: { lt: limit } }, data: { status: 'expired', outputKey: null, inputJson: '{}' } });
  }
  return jobs.length;
}
