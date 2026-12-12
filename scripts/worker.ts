// Background process, separate from the web server. It starts each scheduled command
// below as its own process, one run at a time; a failure is logged and the command is
// started again at the next interval.
//   bun scripts/worker.ts            run until SIGTERM
//   bun scripts/worker.ts --health   exit 0 when the last database check is recent
// DATABASE_URL must be the worker role (tender360_jobs).
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';

type Job = { name: string; enabled: boolean; everyMs: number; command: string[] };
const jobs: Job[] = [
  { name: 'collection', enabled: process.env.ENABLE_PUBLISHER_COLLECTION === 'true', everyMs: 6 * 3600_000, command: ['bun', 'scripts/collect-publishers.ts'] },
];

const heartbeatFile = join(tmpdir(), 'tender360-worker-heartbeat');
const HEARTBEAT_MS = 15_000;

if (process.argv.includes('--health')) {
  const last = Number(await readFile(heartbeatFile, 'utf8').catch(() => '0'));
  process.exit(Date.now() - last < 4 * HEARTBEAT_MS ? 0 : 1);
}

const log = (event: Record<string, unknown>) => console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));
const stop = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => stop.abort());
const pause = (ms: number) => sleep(ms, undefined, { signal: stop.signal }).catch(() => undefined);

const db = new PrismaClient();
async function heartbeat() {
  while (!stop.signal.aborted) {
    try {
      await db.$queryRaw`SELECT 1`;
      await writeFile(heartbeatFile, String(Date.now()));
    } catch { log({ event: 'database_unavailable' }); }
    await pause(HEARTBEAT_MS);
  }
}
async function repeat(job: Job) {
  while (!stop.signal.aborted) {
    const startedAt = Date.now();
    const child = Bun.spawn(job.command, { stdout: 'inherit', stderr: 'inherit' });
    const cancel = () => child.kill('SIGTERM');
    stop.signal.addEventListener('abort', cancel, { once: true });
    const exitCode = await child.exited;
    stop.signal.removeEventListener('abort', cancel);
    log({ event: exitCode === 0 ? 'job_done' : 'job_failed', job: job.name, exitCode, ms: Date.now() - startedAt });
    await pause(job.everyMs);
  }
}

const enabled = jobs.filter(job => job.enabled);
log({ event: 'started', jobs: enabled.map(job => job.name) });
await Promise.all([heartbeat(), ...enabled.map(repeat)]);
await db.$disconnect();
log({ event: 'stopped' });
