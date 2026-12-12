import type { KnowledgeContent } from '@prisma/client';
import { z } from 'zod';
import { recordAudit } from './audit-log';
import { knowledgeKinds } from './knowledge-kinds';
import type { TenantTx } from './tenant-scope';

// Company references. A text can be quoted in a memoir only once a second person has
// approved it. Any edit cancels the approval, and the last editor becomes the author.

export const knowledgeInputSchema = z.object({
  title: z.string().trim().min(3).max(300),
  text: z.string().trim().min(10).max(8_000).refine(value => !value.includes('\u0000')),
  kind: z.enum(knowledgeKinds),
  evidenceDocumentId: z.string().trim().min(1).max(200).nullable(),
}).strict();
export type KnowledgeInput = z.infer<typeof knowledgeInputSchema>;

export class KnowledgeError extends Error {
  constructor(readonly code: 'not_found' | 'conflict' | 'evidence_not_found' | 'same_person' | 'evidence_missing' | 'approved') { super(code); this.name = 'KnowledgeError'; }
}
type Actor = { companyId: string; userId: string };

async function checkEvidence(tx: TenantTx, companyId: string, documentId: string | null) {
  if (documentId && !await tx.vaultDocument.findFirst({ where: { id: documentId, companyId, archivedAt: null }, select: { id: true } })) throw new KnowledgeError('evidence_not_found');
}

/** Writes only if the row is still the one the caller saw. */
async function updateIfUnchanged(tx: TenantTx, actor: Actor, id: string, expectedUpdatedAt: string, data: Partial<KnowledgeContent>) {
  const changed = await tx.knowledgeContent.updateMany({ where: { id, companyId: actor.companyId, updatedAt: new Date(expectedUpdatedAt) }, data });
  if (changed.count === 1) return tx.knowledgeContent.findUniqueOrThrow({ where: { id } });
  throw new KnowledgeError(await tx.knowledgeContent.findFirst({ where: { id, companyId: actor.companyId }, select: { id: true } }) ? 'conflict' : 'not_found');
}

const audit = (tx: TenantTx, actor: Actor, id: string, action: string, details: Record<string, string | boolean> = {}) =>
  recordAudit(tx, { companyId: actor.companyId, actorId: actor.userId, entityType: 'knowledge_content', entityId: id, action, details });

export async function createKnowledge(tx: TenantTx, actor: Actor, input: KnowledgeInput) {
  await checkEvidence(tx, actor.companyId, input.evidenceDocumentId);
  const row = await tx.knowledgeContent.create({ data: { ...input, companyId: actor.companyId, createdBy: actor.userId } });
  await audit(tx, actor, row.id, 'knowledge.created', { kind: input.kind });
  return row;
}

export async function editKnowledge(tx: TenantTx, actor: Actor, id: string, expectedUpdatedAt: string, input: KnowledgeInput) {
  await checkEvidence(tx, actor.companyId, input.evidenceDocumentId);
  const row = await updateIfUnchanged(tx, actor, id, expectedUpdatedAt, { ...input, approved: false, approvedBy: null, approvedAt: null, createdBy: actor.userId });
  await audit(tx, actor, id, 'knowledge.edited', { kind: input.kind });
  return row;
}

/** Requires bid:approve. The approver cannot be the author; a missing document must be accepted knowingly. */
export async function approveKnowledge(tx: TenantTx, actor: Actor, id: string, expectedUpdatedAt: string, acceptWithoutEvidence: boolean) {
  const current = await tx.knowledgeContent.findFirst({ where: { id, companyId: actor.companyId } });
  if (!current) throw new KnowledgeError('not_found');
  if (current.createdBy === null || current.createdBy === actor.userId) throw new KnowledgeError('same_person');
  if (!current.evidenceDocumentId && !acceptWithoutEvidence) throw new KnowledgeError('evidence_missing');
  await checkEvidence(tx, actor.companyId, current.evidenceDocumentId);
  const row = await updateIfUnchanged(tx, actor, id, expectedUpdatedAt, { approved: true, approvedBy: actor.userId, approvedAt: new Date() });
  await audit(tx, actor, id, 'knowledge.approved', { withEvidence: current.evidenceDocumentId !== null });
  return row;
}

export async function withdrawKnowledge(tx: TenantTx, actor: Actor, id: string, expectedUpdatedAt: string) {
  const row = await updateIfUnchanged(tx, actor, id, expectedUpdatedAt, { approved: false, approvedBy: null, approvedAt: null });
  await audit(tx, actor, id, 'knowledge.withdrawn');
  return row;
}

/** An approved text may be quoted in a memoir: its approval is withdrawn first. */
export async function deleteKnowledge(tx: TenantTx, actor: Actor, id: string, expectedUpdatedAt: string) {
  const removed = await tx.knowledgeContent.deleteMany({ where: { id, companyId: actor.companyId, approved: false, updatedAt: new Date(expectedUpdatedAt) } });
  if (removed.count !== 1) {
    const current = await tx.knowledgeContent.findFirst({ where: { id, companyId: actor.companyId }, select: { approved: true } });
    throw new KnowledgeError(!current ? 'not_found' : current.approved ? 'approved' : 'conflict');
  }
  await audit(tx, actor, id, 'knowledge.deleted');
}

export async function listKnowledge(tx: TenantTx, companyId: string, withDocuments: boolean) {
  const rows = await tx.knowledgeContent.findMany({ where: { companyId }, orderBy: [{ approved: 'asc' }, { updatedAt: 'desc' }], take: 500 });
  const userIds = [...new Set(rows.flatMap(row => [row.createdBy, row.approvedBy]).filter((id): id is string => id !== null))];
  const users = new Map((await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } })).map(user => [user.id, user.name || user.email]));
  // Titles of administrative documents are shown only to roles that may read the vault.
  const documents = withDocuments ? await tx.vaultDocument.findMany({ where: { companyId, archivedAt: null }, orderBy: { label: 'asc' }, take: 500, select: { id: true, label: true, expiresOn: true } }) : [];
  return {
    documents,
    contents: rows.map(row => ({
      id: row.id, title: row.title, text: row.text, kind: row.kind, approved: row.approved, evidenceDocumentId: row.evidenceDocumentId,
      evidenceLabel: documents.find(document => document.id === row.evidenceDocumentId)?.label ?? null,
      author: row.createdBy ? users.get(row.createdBy) ?? 'Ancien membre' : null, approver: row.approvedBy ? users.get(row.approvedBy) ?? 'Ancien membre' : null,
      authorId: row.createdBy, approvedAt: row.approvedAt?.toISOString() ?? null, updatedAt: row.updatedAt.toISOString(),
    })),
  };
}
