import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// The worker and the web application share the directory of the produced files. The worker
// leaves a dated file there, so that a request that waits can be explained without a table.

const ALIVE = '.worker-alive';
/** The worker writes every 15 seconds at most; three missed turns mean that it is gone. */
export const HEARTBEAT_MS = 15_000;
export const WAIT_LIMIT_MS = 60_000;

export async function reportWorkerAlive(root: string) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  await writeFile(join(root, ALIVE), `${new Date().toISOString()}\n`, { mode: 0o600 });
}

const workerIsAlive = (root: string | undefined, now: Date) => root ? stat(join(root, ALIVE)).then(file => now.getTime() - file.mtimeMs < WAIT_LIMIT_MS, () => false) : Promise.resolve(false);

type Waiting = { status: string; updatedAt: Date; leaseExpiresAt: Date | null };
/** Waiting for more than a minute, or left by a worker that no longer renews its lease. */
export const isDelayed = (job: Waiting, now: Date) => job.status === 'queued' ? now.getTime() - job.updatedAt.getTime() > WAIT_LIMIT_MS : job.status === 'running' && job.leaseExpiresAt !== null && job.leaseExpiresAt < now;

export type ServiceDelay = 'busy' | 'silent' | null;
/** A worker that is present takes a request within seconds: if one still waits, the worker is occupied. */
export async function serviceDelay(jobs: readonly Waiting[], root: string | undefined, now: Date): Promise<ServiceDelay> {
  if (!jobs.some(job => isDelayed(job, now))) return null;
  return await workerIsAlive(root, now) ? 'busy' : 'silent';
}
