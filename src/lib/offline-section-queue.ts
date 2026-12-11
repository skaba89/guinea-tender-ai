import { z } from 'zod';

const id = z.string().trim().min(1).max(200);
const blockedSection = /^(rccm|nif|attestation_fiscale|attestation_sociale|certification|reference|justificatif|vault|administrative)$/i;

const entrySchema = z.object({
  companyId: id,
  userId: id,
  draftId: id,
  sectionId: id,
  body: z.string().trim().min(1).max(8_000),
  baseUpdatedAt: z.iso.datetime({ offset: true }),
  sensitive: z.literal(false),
}).strict();

export type OfflineSectionEdit = z.infer<typeof entrySchema>;

function sectionKey(entry: Pick<OfflineSectionEdit, 'draftId' | 'sectionId'>) {
  return `${entry.draftId}\0${entry.sectionId}`;
}

// Draft section text only. Administrative vault documents are rejected.
export function queueOfflineSection(queue: readonly unknown[], raw: unknown, scope: { companyId: string; userId: string }) {
  const next = entrySchema.parse(raw);
  if (blockedSection.test(next.sectionId)) throw new Error('Administrative documents are not cached offline');
  if (next.companyId !== scope.companyId || next.userId !== scope.userId || queue.length > 100) throw new Error('Invalid queue scope');
  const entries = queue.map(item => entrySchema.parse(item));
  if (entries.some(item => item.companyId !== scope.companyId || item.userId !== scope.userId)) throw new Error('Invalid existing queue');
  if (new Set(entries.map(sectionKey)).size !== entries.length) throw new Error('Invalid existing queue');
  const existing = entries.find(item => sectionKey(item) === sectionKey(next));
  if (existing && existing.baseUpdatedAt !== next.baseUpdatedAt) throw new Error('Conflicting base version');
  const result = entries.filter(item => sectionKey(item) !== sectionKey(next)).concat(next);
  if (result.length > 100) throw new Error('Queue full');
  return result;
}

export function resolveOfflineSectionConflict(local: unknown, server: unknown, choice: 'keep_local' | 'keep_server') {
  const left = entrySchema.parse(local);
  const right = entrySchema.parse(server);
  if (blockedSection.test(left.sectionId) || blockedSection.test(right.sectionId)) throw new Error('Administrative documents are not cached offline');
  if (left.companyId !== right.companyId || left.userId !== right.userId || left.draftId !== right.draftId || left.sectionId !== right.sectionId) {
    throw new Error('Conflict is not the same section');
  }
  if (choice !== 'keep_local' && choice !== 'keep_server') throw new Error('Explicit resolution required');
  const chosen = choice === 'keep_local' ? left : right;
  return { ...chosen, resolution: choice, requiresHumanReview: false as const, submissionAuthorized: false as const };
}
