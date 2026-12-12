import { createHash, randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { recordAudit } from './audit-log';
import { canAccessCompany } from './company-permissions';
import { assessAdministrativeInventory, assessDocumentValidity } from './document-validity';
import { detectFileType, fileTypes, safeFileName } from './file-type';
import { HttpError } from './tenant-route';
import { withTenant, type TenantTx } from './tenant-scope';
import { loadVaultFile, removeVaultFile, storeVaultFile } from './vault-file-storage';
import { vaultKey, vaultObjectId, type VaultConfig } from './vault-keyring';
import { MAX_VAULT_FILE_BYTES, vaultKindIds } from './vault-kinds';

export const MAX_COMPANY_VAULT_BYTES = 1024 * 1024 * 1024;

const id = z.string().trim().min(1).max(200);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value);
const dates = { issuedOn: day.nullable(), expiresOn: day.nullable() };
const ordered = (value: { issuedOn: string | null; expiresOn: string | null }) => !value.issuedOn || !value.expiresOn || value.expiresOn >= value.issuedOn;
const description = { label: z.string().trim().min(1).max(200), reference: z.string().trim().max(200).nullable(), reusable: z.boolean() };

export const depositSchema = z.object({ companyId: id, kind: z.enum(vaultKindIds), ...description, ...dates }).strict().refine(ordered);
export const replaceSchema = z.object({ companyId: id, documentId: id, expectedVersion: z.number().int().positive(), ...dates }).strict().refine(ordered);
export const updateSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('describe'), companyId: id, documentId: id, expectedUpdatedAt: z.iso.datetime(), ...description, ...dates }).strict().refine(ordered),
  z.object({ action: z.literal('archive'), companyId: id, documentId: id, expectedUpdatedAt: z.iso.datetime() }).strict(),
  z.object({ action: z.literal('unarchive'), companyId: id, documentId: id, expectedUpdatedAt: z.iso.datetime() }).strict(),
]);

// Calendar day in Guinea, which is on UTC all year.
export const todayInGuinea = () => new Date().toISOString().slice(0, 10);
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const conflict = () => new HttpError(409, 'Document modifié ou archivé entre-temps. Rechargez la liste.');

type UploadedFile = { name: string; bytes: Buffer };

function inspectUpload(file: UploadedFile) {
  if (!file.bytes.length) throw new HttpError(400, 'Le fichier est vide.');
  if (file.bytes.length > MAX_VAULT_FILE_BYTES) throw new HttpError(413, 'Le fichier dépasse 10 Mo.');
  const type = detectFileType(file.bytes);
  if (!type) throw new HttpError(415, 'Contenu non reconnu. Formats acceptés : PDF, PNG, JPEG, DOCX et XLSX sans macro.');
  const fileName = safeFileName(file.name, type);
  if (!fileName) throw new HttpError(415, `Le contenu est de type ${type.toUpperCase()} : le nom du fichier doit porter cette extension.`);
  return { fileName, mediaType: fileTypes[type], sizeBytes: file.bytes.length, sha256: digest(file.bytes) };
}

/**
 * The encrypted file is complete on disk before the row that names it is committed.
 * If the transaction fails, the file is removed; if the process dies in between, the
 * file is never read and holds only encrypted bytes.
 */
async function withStoredFile<T>(config: VaultConfig, companyId: string, bytes: Buffer, commit: (stored: { id: string; storageKey: string; keyId: string }) => Promise<T>) {
  const versionId = randomUUID(), keyId = config.currentKeyId, objectId = vaultObjectId(versionId, keyId);
  const storageKey = await storeVaultFile(config.root, companyId, objectId, bytes, vaultKey(config, keyId));
  try { return await commit({ id: versionId, storageKey, keyId }); }
  catch (error) {
    await removeVaultFile(config.root, companyId, objectId).catch(() => undefined);
    throw error;
  }
}

async function assertCapacity(tx: TenantTx, companyId: string, added: number) {
  const used = (await tx.vaultDocumentVersion.aggregate({ where: { companyId }, _sum: { sizeBytes: true } }))._sum.sizeBytes ?? 0;
  if (used + added > MAX_COMPANY_VAULT_BYTES) throw new HttpError(413, 'Capacité du coffre-fort atteinte (1 Go par entreprise).');
}

export async function depositDocument(db: PrismaClient, config: VaultConfig, userId: string, input: z.infer<typeof depositSchema>, file: UploadedFile) {
  // Checked before any byte is written: a refused caller must not consume disk space.
  await withTenant(db, userId, input.companyId, 'vault:write', tx => assertCapacity(tx, input.companyId, file.bytes.length));
  const upload = inspectUpload(file);
  return withStoredFile(config, input.companyId, file.bytes, stored => withTenant(db, userId, input.companyId, 'vault:write', async tx => {
    await assertCapacity(tx, input.companyId, upload.sizeBytes);
    const document = await tx.vaultDocument.create({ data: { ...input, currentVersion: 1, createdBy: userId } });
    await tx.vaultDocumentVersion.create({ data: { ...upload, ...stored, companyId: input.companyId, documentId: document.id, version: 1, uploadedBy: userId } });
    await recordAudit(tx, { companyId: input.companyId, actorId: userId, entityType: 'vault_document', entityId: document.id, action: 'vault.deposited', details: { kind: input.kind, version: 1, sha256: upload.sha256, sizeBytes: upload.sizeBytes } });
    return { id: document.id, version: 1 };
  }));
}

export async function replaceDocument(db: PrismaClient, config: VaultConfig, userId: string, input: z.infer<typeof replaceSchema>, file: UploadedFile) {
  const { companyId, documentId, expectedVersion } = input, version = expectedVersion + 1;
  await withTenant(db, userId, companyId, 'vault:write', tx => assertCapacity(tx, companyId, file.bytes.length));
  const upload = inspectUpload(file);
  return withStoredFile(config, companyId, file.bytes, stored => withTenant(db, userId, companyId, 'vault:write', async tx => {
    const before = await tx.vaultDocument.findFirst({ where: { id: documentId, companyId } });
    if (!before) throw new HttpError(404, 'Document introuvable.');
    const changed = await tx.vaultDocument.updateMany({
      where: { id: documentId, companyId, currentVersion: expectedVersion, archivedAt: null },
      data: { currentVersion: version, issuedOn: input.issuedOn, expiresOn: input.expiresOn },
    });
    if (changed.count !== 1) throw conflict();
    await assertCapacity(tx, companyId, upload.sizeBytes);
    await tx.vaultDocumentVersion.create({ data: { ...upload, ...stored, companyId, documentId, version, uploadedBy: userId } });
    // The document only carries the dates of its current file; the previous ones stay in the trail.
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'vault_document', entityId: documentId, action: 'vault.replaced', details: { version, sha256: upload.sha256, sizeBytes: upload.sizeBytes, previousIssuedOn: before.issuedOn, previousExpiresOn: before.expiresOn } });
    return { id: documentId, version };
  }));
}

export async function updateDocument(db: PrismaClient, userId: string, input: z.infer<typeof updateSchema>) {
  const { companyId, documentId } = input;
  return withTenant(db, userId, companyId, 'vault:write', async tx => {
    const before = await tx.vaultDocument.findFirst({ where: { id: documentId, companyId } });
    if (!before) throw new HttpError(404, 'Document introuvable.');
    const archived = input.action === 'unarchive';
    const data = input.action === 'describe'
      ? { label: input.label, reference: input.reference, reusable: input.reusable, issuedOn: input.issuedOn, expiresOn: input.expiresOn }
      : { archivedAt: archived ? null : new Date() };
    const changed = await tx.vaultDocument.updateMany({
      where: { id: documentId, companyId, updatedAt: new Date(input.expectedUpdatedAt), archivedAt: archived ? { not: null } : null },
      data,
    });
    if (changed.count !== 1) throw conflict();
    const action = { describe: 'vault.described', archive: 'vault.archived', unarchive: 'vault.unarchived' }[input.action];
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'vault_document', entityId: documentId, action, details: input.action === 'describe' ? { previousIssuedOn: before.issuedOn, previousExpiresOn: before.expiresOn } : {} });
    return { id: documentId };
  });
}

export async function listDocuments(db: PrismaClient, userId: string, companyId: string, archived: boolean) {
  return withTenant(db, userId, companyId, 'vault:read', async tx => {
    const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } } });
    const rows = await tx.vaultDocument.findMany({
      where: { companyId, archivedAt: archived ? { not: null } : null },
      orderBy: [{ kind: 'asc' }, { createdAt: 'desc' }], take: 500,
      include: { versions: { orderBy: { version: 'desc' }, select: { version: true, fileName: true, mediaType: true, sizeBytes: true, sha256: true, createdAt: true } } },
    });
    const today = todayInGuinea();
    return {
      canWrite: canAccessCompany({ userId, companyId, permission: 'vault:write', membership }),
      documents: rows.map(({ companyId: _company, createdBy: _author, ...row }) => ({ ...row, validity: assessDocumentValidity(row, today) })),
    };
  });
}

/** Compares the kinds a tender asks for with the files actually held in the vault. */
export async function assessVault(db: PrismaClient, userId: string, companyId: string, requiredKinds: readonly string[]) {
  return withTenant(db, userId, companyId, 'vault:read', async tx => {
    const rows = await tx.vaultDocument.findMany({ where: { companyId, archivedAt: null }, select: { id: true, kind: true, issuedOn: true, expiresOn: true }, take: 500 });
    return assessAdministrativeInventory(requiredKinds, rows, todayInGuinea());
  });
}

/** Opens one version and compares it with the digest taken at deposit. The opening is recorded before any byte is returned. */
export async function openVaultDocument(db: PrismaClient, config: VaultConfig, userId: string, companyId: string, documentId: string, version?: number) {
  const row = await withTenant(db, userId, companyId, 'vault:read', async tx => {
    const document = await tx.vaultDocument.findFirst({ where: { id: documentId, companyId } });
    return document && tx.vaultDocumentVersion.findFirst({ where: { companyId, documentId, version: version ?? document.currentVersion } });
  });
  if (!row) throw new HttpError(404, 'Document introuvable.');
  const audit = (action: string) => withTenant(db, userId, companyId, 'vault:read', tx => recordAudit(tx, { companyId, actorId: userId, entityType: 'vault_document', entityId: documentId, action, details: { version: row.version, sha256: row.sha256 } }));
  const bytes = await readVersion(config, row).catch(() => null);
  if (!bytes) {
    await audit('vault.open_failed');
    throw new HttpError(503, 'Le fichier ne peut pas être ouvert : son intégrité n’est pas garantie. Contactez l’administrateur.');
  }
  await audit('vault.downloaded');
  return { bytes, fileName: row.fileName, mediaType: row.mediaType };
}

type StoredVersion = { id: string; companyId: string; keyId: string; sha256: string };

export async function readVersion(config: VaultConfig, row: StoredVersion) {
  const bytes = await loadVaultFile(config.root, row.companyId, vaultObjectId(row.id, row.keyId), vaultKey(config, row.keyId));
  if (digest(bytes) !== row.sha256) throw Error('Vault digest mismatch');
  return bytes;
}
