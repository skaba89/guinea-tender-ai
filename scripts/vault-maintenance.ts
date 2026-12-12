// Operator commands for the vault. They need ADMIN_DATABASE_URL: neither the web role
// nor the worker role may change a stored version.
//   bun scripts/vault-maintenance.ts verify   opens every file and compares its digest
//   bun scripts/vault-maintenance.ts rotate   re-encrypts with VAULT_CURRENT_KEY; safe to interrupt and rerun
//   bun scripts/vault-maintenance.ts purge    deletes files no row refers to, older than one hour
// Order for a rotation: rotate, verify, back up, purge, then retire the old key.
import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { recordAudit } from '../src/lib/audit-log';
import { storeVaultFile, vaultStorageKey } from '../src/lib/vault-file-storage';
import { readVaultConfig, vaultKey, vaultObjectId, type VaultConfig } from '../src/lib/vault-keyring';
import { readVersion } from '../src/lib/vault-repository';

type Report = { done: number; skipped: number; failed: string[] };
const PAGE = 100;

async function eachVersion(db: PrismaClient, where: object, visit: (row: Awaited<ReturnType<typeof page>>[number]) => Promise<void>) {
  for (let cursor = ''; ;) {
    const rows = await page(db, where, cursor);
    for (const row of rows) await visit(row);
    if (rows.length < PAGE) return;
    cursor = rows[rows.length - 1].id;
  }
}
const page = (db: PrismaClient, where: object, cursor: string) => db.vaultDocumentVersion.findMany({ where: { ...where, id: { gt: cursor } }, orderBy: { id: 'asc' }, take: PAGE });

export async function verifyVault(db: PrismaClient, config: VaultConfig): Promise<Report> {
  const report: Report = { done: 0, skipped: 0, failed: [] };
  await eachVersion(db, {}, async row => {
    try { await readVersion(config, row); report.done += 1; } catch { report.failed.push(row.id); }
  });
  return report;
}

/**
 * For each file still under another key: write the new copy, read it back, then move the
 * row. The old copy stays until `purge`, so a crash at any point loses nothing and a
 * concurrent download keeps working. Rerunning resumes with the remaining rows.
 */
export async function rotateVault(db: PrismaClient, config: VaultConfig, limit = Infinity): Promise<Report> {
  const report: Report = { done: 0, skipped: 0, failed: [] }, keyId = config.currentKeyId;
  await eachVersion(db, { keyId: { not: keyId } }, async row => {
    if (report.done >= limit) { report.skipped += 1; return; }
    try {
      const bytes = await readVersion(config, row), objectId = vaultObjectId(row.id, keyId);
      await storeVaultFile(config.root, row.companyId, objectId, bytes, vaultKey(config, keyId)).catch(error => {
        // Left by an interrupted run: it is checked below like a fresh copy.
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      });
      await readVersion(config, { ...row, keyId });
      await db.$transaction(async tx => {
        const moved = await tx.vaultDocumentVersion.updateMany({ where: { id: row.id, keyId: row.keyId }, data: { keyId, storageKey: vaultStorageKey(row.companyId, objectId) } });
        if (moved.count === 1) await recordAudit(tx, { companyId: row.companyId, actorId: 'operator', entityType: 'vault_document', entityId: row.documentId, action: 'vault.rekeyed', details: { version: row.version, fromKey: row.keyId, toKey: keyId } });
      });
      report.done += 1;
    } catch { report.failed.push(row.id); }
  });
  return report;
}

/**
 * Under row-level security a restricted role sees no row: verify would report success
 * and purge would delete every file. Refuse to run in that case.
 */
export async function assertSeesEveryRow(db: PrismaClient, url: string) {
  if (!/^postgres(ql)?:/.test(url)) return;
  const [role] = await db.$queryRaw<{ full: boolean }[]>`SELECT (rolsuper OR rolbypassrls) AS full FROM pg_roles WHERE rolname = current_user`;
  if (!role?.full) throw Error('This role is subject to row-level security; use the administration role');
}

/**
 * Deletes nothing unless every recorded version opens, which also rules out a wrong
 * database. The one-hour margin protects an upload whose row is not committed yet.
 */
export async function purgeVault(db: PrismaClient, config: VaultConfig, minimumAgeMs = 3_600_000): Promise<Report> {
  const check = await verifyVault(db, config);
  if (check.failed.length || !check.done) throw Error('Purge refused: the vault is not fully readable with this database and keyring');
  const report: Report = { done: 0, skipped: 0, failed: [] };
  for (const company of await readdir(config.root, { withFileTypes: true })) {
    if (!company.isDirectory() || !/^[0-9a-f]{64}$/.test(company.name)) continue;
    for (const name of await readdir(join(config.root, company.name))) {
      const storageKey = `${company.name}/${name}`, path = join(config.root, storageKey);
      if (Date.now() - (await stat(path)).mtimeMs < minimumAgeMs) { report.skipped += 1; continue; }
      if (await db.vaultDocumentVersion.count({ where: { storageKey } })) continue;
      await unlink(path);
      report.done += 1;
    }
  }
  return report;
}

if (import.meta.main) {
  const command = process.argv[2], url = process.env.ADMIN_DATABASE_URL, config = readVaultConfig();
  const commands = { verify: verifyVault, rotate: rotateVault, purge: purgeVault } as const;
  if (!url || !config || !command || !Object.hasOwn(commands, command)) {
    console.error('Usage: ADMIN_DATABASE_URL=... VAULT_STORAGE_ROOT=... VAULT_KEYS=... VAULT_CURRENT_KEY=... bun scripts/vault-maintenance.ts verify|rotate|purge');
    process.exit(2);
  }
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    await assertSeesEveryRow(db, url);
    const report = await commands[command as keyof typeof commands](db, config);
    console.log(JSON.stringify({ command, currentKey: config.currentKeyId, ...report }));
    if (report.failed.length) process.exitCode = 1;
  } finally { await db.$disconnect(); }
}
