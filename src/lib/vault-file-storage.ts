import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, open, readFile, unlink } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { openDocument, sealDocument } from './document-envelope';

// Encrypted files on a private, operator-controlled disk. The caller must have
// authorized the company first. Names are digests, so the disk shows neither the
// company nor the document.

function segment(id: string) {
  if (!id.trim() || id.length > 400) throw Error('Invalid scope');
  return createHash('sha256').update(id).digest('hex');
}

function checkedRoot(root: string) {
  if (!isAbsolute(root)) throw Error('Absolute private root required');
  return root;
}

export function vaultStorageKey(companyId: string, objectId: string) {
  return `${segment(companyId)}/${segment(objectId)}.enc`;
}

/**
 * Writes to a temporary file, flushes it, then publishes it under its final name.
 * An interruption leaves at most a .tmp file that no reader ever opens. An existing
 * file is never overwritten.
 */
export async function storeVaultFile(root: string, companyId: string, objectId: string, bytes: Buffer, key: Buffer) {
  const storageKey = vaultStorageKey(companyId, objectId);
  const directory = join(checkedRoot(root), segment(companyId));
  const temporary = join(directory, `${randomUUID()}.tmp`);
  const envelope = sealDocument(bytes, key, companyId, objectId);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  try {
    const file = await open(temporary, 'wx', 0o600);
    try { await file.writeFile(envelope); await file.sync(); } finally { await file.close(); }
    await link(temporary, join(root, storageKey));
  } finally { await unlink(temporary).catch(() => undefined); }
  return storageKey;
}

export async function loadVaultFile(root: string, companyId: string, objectId: string, key: Buffer) {
  return openDocument(await readFile(join(checkedRoot(root), vaultStorageKey(companyId, objectId))), key, companyId, objectId);
}

export async function removeVaultFile(root: string, companyId: string, objectId: string) {
  await unlink(join(checkedRoot(root), vaultStorageKey(companyId, objectId)));
}
