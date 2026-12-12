import { z } from 'zod';

// Pure rules of the offline queue: what may wait on the device, how successive
// edits merge, and what an answer of the server means. No storage, no network.

const id = z.string().trim().min(1).max(200);
const day = z.iso.date().nullable();
const version = z.number().int().min(0);

// Administrative files and financial data never enter the device cache.
const blockedSection = /^(rccm|nif|attestation_fiscale|attestation_sociale|certification|reference|justificatif|vault|administrative|financial|finance|costs?|margins?|offer)$/i;
export const allowedOffline = (key: string) => !blockedSection.test(key);
const sectionKey = z.string().regex(/^[a-z][a-z0-9_]{0,79}$/).refine(allowedOffline, 'Not available offline');

const sectionFields = z.object({ body: z.string().max(20_000) }).strict();
const titleFields = z.object({ title: z.string().trim().min(1).max(500) }).strict();
const taskFields = z.object({
  title: z.string().trim().min(1).max(300), description: z.string().max(4000), status: z.enum(['todo', 'in_progress', 'done', 'cancelled']), dueOn: day, assigneeId: id.nullable(),
}).partial().strict();

/** What the browser sends. userId is compared with the session: edits of one person are never saved under another. */
export const syncSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('section'), userId: id, companyId: id, draftId: id, target: sectionKey, expectedVersion: version, fields: sectionFields }).strict(),
  z.object({ kind: z.literal('title'), userId: id, companyId: id, draftId: id, target: z.literal('title'), expectedVersion: version, fields: titleFields }).strict(),
  z.object({ kind: z.literal('task'), userId: id, companyId: id, draftId: id, target: id, expectedVersion: version, fields: taskFields }).strict(),
  z.object({ kind: z.literal('new_task'), userId: id, companyId: id, draftId: id, target: z.uuid(), expectedVersion: version, fields: taskFields.omit({ status: true }).required({ title: true }).extend({ parentId: id.nullable().optional() }).strict() }).strict(),
  z.object({ kind: z.literal('new_comment'), userId: id, companyId: id, draftId: id, target: z.uuid(), expectedVersion: version, fields: z.object({ body: z.string().trim().min(1).max(4000), taskId: id.nullable().optional() }).strict() }).strict(),
]);
export type SyncRequest = z.infer<typeof syncSchema>;
export type SyncKind = SyncRequest['kind'];
export type Fields = Record<string, string | null>;
export type Scope = { userId: string; companyId: string };

export type QueueEntry = Scope & {
  /** One entry per edited object, so ten edits of a section are one request. */
  key: string;
  seq: number;
  draftId: string;
  kind: SyncKind;
  target: string;
  fields: Fields;
  /** Values and version the edit started from. */
  base: Fields;
  baseVersion: number;
  /** Values of the last request, kept until an answer arrives: the answer may have been lost. */
  sent: Fields | null;
  revision: number;
  state: 'pending' | 'conflict' | 'rejected';
  server: { version: number; fields: Fields } | null;
  message: string | null;
  editedAt: string;
};
export type Edit = Scope & Pick<QueueEntry, 'draftId' | 'kind' | 'target' | 'fields' | 'base' | 'baseVersion'>;

export const MAX_QUEUE = 200;
export const entryKey = (edit: Pick<Edit, 'userId' | 'companyId' | 'draftId' | 'kind' | 'target'>) =>
  JSON.stringify([edit.userId, edit.companyId, edit.draftId, edit.kind === 'new_task' ? 'task' : edit.kind, edit.target]);

export const toRequest = (entry: QueueEntry): SyncRequest => syncSchema.parse({
  kind: entry.kind, userId: entry.userId, companyId: entry.companyId, draftId: entry.draftId, target: entry.target, expectedVersion: entry.baseVersion, fields: entry.fields,
});

const same = (a: Fields, b: Fields) => Object.keys(a).every(name => (a[name] ?? null) === (b[name] ?? null));

/** Adds an edit, or folds it into the one already waiting for the same object. */
export function mergeEdit(existing: QueueEntry | null, edit: Edit, seq: number, now = new Date()): QueueEntry {
  if (existing && (existing.userId !== edit.userId || existing.companyId !== edit.companyId)) throw new Error('Invalid queue scope');
  if (existing?.state === 'conflict') throw new Error('Résolvez d’abord le conflit de cet élément.');
  const entry: QueueEntry = existing ? {
    ...existing,
    // Not created on the server yet: the edit simply changes what will be created.
    fields: { ...existing.fields, ...edit.fields },
    base: { ...edit.base, ...existing.base },
    state: 'pending', message: null, revision: existing.revision + 1, editedAt: now.toISOString(),
  } : {
    key: entryKey(edit), seq, userId: edit.userId, companyId: edit.companyId, draftId: edit.draftId, kind: edit.kind, target: edit.target,
    fields: edit.fields, base: edit.base, baseVersion: edit.baseVersion, sent: null, revision: 1, state: 'pending', server: null, message: null, editedAt: now.toISOString(),
  };
  toRequest(entry);
  return entry;
}

/** null: nothing left to send. */
export type Settled = QueueEntry | null;

/** The server saved `entry.sent`. The person may have typed more since the request left. */
export function settleSaved(current: QueueEntry, sentRevision: number, saved: { version: number }): Settled {
  if (current.revision === sentRevision) return null;
  const created = current.kind === 'new_task';
  const fields = { ...current.fields };
  if (created) delete fields.parentId;
  return { ...current, kind: created ? 'task' : current.kind, fields, base: current.sent ?? current.base, baseVersion: saved.version, sent: null };
}

/**
 * The server holds another version. It is a real conflict only if someone changed
 * these very values: our own lost answer, or a change elsewhere on the same object
 * (a due date while a title was edited), is retried on the new version.
 */
export function settleConflict(current: QueueEntry, server: { version: number; fields: Fields } | null): Settled {
  if (!server) return { ...current, state: 'conflict', server: null, message: 'Cet élément n’existe plus sur le serveur.' };
  const theirs = Object.fromEntries(Object.keys(current.fields).map(name => [name, server.fields[name] ?? null]));
  if (same(current.fields, theirs)) return null;
  if (same(current.base, theirs) || (current.sent && same(current.sent, theirs))) {
    return { ...current, base: theirs, baseVersion: server.version, sent: null };
  }
  return { ...current, state: 'conflict', server: { version: server.version, fields: theirs }, message: null };
}

export type Resolution = { choice: 'mine' } | { choice: 'server' } | { choice: 'merged'; fields: Fields };

/** A conflict is only left by an explicit choice of the person. */
export function resolveConflict(entry: QueueEntry, resolution: Resolution, now = new Date()): Settled {
  if (entry.state !== 'conflict') throw new Error('No conflict to resolve');
  if (resolution.choice === 'server') return null;
  const version = entry.server?.version ?? 0;
  const resolved: QueueEntry = {
    ...entry, fields: resolution.choice === 'merged' ? { ...entry.fields, ...resolution.fields } : entry.fields,
    base: entry.server?.fields ?? {}, baseVersion: version, sent: null, server: null, message: null, state: 'pending', revision: entry.revision + 1, editedAt: now.toISOString(),
  };
  toRequest(resolved);
  return resolved;
}
