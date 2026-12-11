import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { queueOfflineSection, type OfflineSectionEdit } from './offline-section-queue';

type StoredSection = {
  companyId: string;
  draftId: string;
  sectionId: string;
  body: string;
  updatedAt: string;
  version: number;
};

const segment = (value: string) => createHash('sha256').update(value).digest('hex');

function fileFor(root: string, companyId: string, draftId: string, sectionId: string) {
  if (!isAbsolute(root)) throw new Error('Absolute private root required');
  return join(root, segment(companyId), segment(draftId), `${segment(sectionId)}.json`);
}

async function readStored(root: string, companyId: string, draftId: string, sectionId: string): Promise<StoredSection | null> {
  try {
    const parsed = JSON.parse(await readFile(fileFor(root, companyId, draftId, sectionId), 'utf8')) as StoredSection;
    if (parsed.companyId !== companyId || parsed.draftId !== draftId || parsed.sectionId !== sectionId) throw new Error('Section scope mismatch');
    return parsed;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function applyOfflineSection(root: string, raw: unknown, scope: { companyId: string; userId: string }, expectedVersion: number) {
  const [edit] = queueOfflineSection([], raw, scope);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion > 10_000) throw new Error('Invalid version');
  const current = await readStored(root, edit.companyId, edit.draftId, edit.sectionId);
  const currentVersion = current?.version ?? 0;
  if (currentVersion !== expectedVersion) {
    return { conflict: true as const, server: current, submissionAuthorized: false as const };
  }
  const next: StoredSection = {
    companyId: edit.companyId,
    draftId: edit.draftId,
    sectionId: edit.sectionId,
    body: edit.body,
    updatedAt: new Date().toISOString(),
    version: currentVersion + 1,
  };
  const target = fileFor(root, edit.companyId, edit.draftId, edit.sectionId);
  await mkdir(join(root, segment(edit.companyId), segment(edit.draftId)), { recursive: true, mode: 0o700 });
  await writeFile(target, JSON.stringify(next), { mode: 0o600 });
  return { conflict: false as const, section: next, submissionAuthorized: false as const };
}

export type { OfflineSectionEdit };
