// Produces the documents asked for in the workspace. One process is enough; several can run.
//   WORKER_DATABASE_URL    role tender360_jobs
//   VAULT_*                same values as the web application (docs/VAULT.md)
//   DOCUMENT_FACTORY_ROOT  private directory of the produced files, shared with the web application
//   RENDER_EXCHANGE_ROOT   directory shared with the PDF container (docs/DOCUMENT_FACTORY.md)
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { ProductionError, produce } from '../src/lib/document-factory/produce';
import { claimDocumentJob, expireDocumentOutputs, factoryStorage, releaseDocumentJob, runDocumentJob } from '../src/lib/document-factory/queue';
import { createRenderer } from '../src/lib/document-factory/renderer';
import { HEARTBEAT_MS, reportWorkerAlive } from '../src/lib/document-factory/worker-status';
import { readVaultConfig } from '../src/lib/vault-keyring';
import { readVersion } from '../src/lib/vault-repository';

const { WORKER_DATABASE_URL: url, RENDER_EXCHANGE_ROOT: exchange } = process.env;
const vault = readVaultConfig(), storage = vault && factoryStorage(vault);
if (!url || !exchange || !vault || !storage) throw Error('Missing WORKER_DATABASE_URL, RENDER_EXCHANGE_ROOT, VAULT_* or DOCUMENT_FACTORY_ROOT');

const db = new PrismaClient({ datasourceUrl: url }), owner = `document-${randomUUID()}`, renderPdf = createRenderer(exchange);
const log = (event: string, details: Record<string, unknown> = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...details }));
let stopping = false, current: string | null = null, wake = () => {};
async function stop() {
  if (stopping) return;
  stopping = true; wake();
  if (current) await releaseDocumentJob(db, current, owner).catch(() => undefined);
  log('stopped');
  process.exit(0);
}
process.on('SIGTERM', stop); process.on('SIGINT', stop);

log('started', { owner });
// Tells the web application that requests are being taken; silent while the queue cannot be read.
let reading = false;
const beat = () => reading && reportWorkerAlive(storage.root).catch(error => log('error', { name: error.code ?? 'heartbeat' }));
setInterval(beat, HEARTBEAT_MS);
let cleanedAt = 0;
while (!stopping) {
  try {
    if (Date.now() - cleanedAt > 3_600_000) { cleanedAt = Date.now(); const expired = await expireDocumentOutputs(db, storage); if (expired) log('expired', { count: expired }); }
    const job = await claimDocumentJob(db, owner);
    if (!reading) { reading = true; await beat(); }
    if (job) {
      current = job.id;
      const started = Date.now();
      const result = await runDocumentJob(db, storage, job, owner, (kind, input, companyId, progress) => produce(kind, input, {
        renderPdf, progress,
        // The row is read again: its company must be the job's, whatever the frozen request says.
        openPiece: async piece => {
          const row = await db.vaultDocumentVersion.findFirst({ where: { id: piece.versionId, documentId: piece.documentId, companyId, sha256: piece.sha256 } });
          return row ? readVersion(vault, row).catch(() => { throw new ProductionError('piece_unreadable'); }) : Promise.reject(new ProductionError('piece_unreadable'));
        },
      }));
      current = null;
      log('job', { id: job.id, kind: job.kind, attempt: job.attempts, result, ms: Date.now() - started });
      continue;
    }
  } catch (error) { current = null; reading = false; log('error', { name: error instanceof Error ? error.name : 'unknown' }); }
  await new Promise<void>(resolve => { wake = resolve; setTimeout(resolve, 2000); });
}
