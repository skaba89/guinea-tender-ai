import type { PrismaClient } from '@prisma/client';
import { createBidComment, createBidTask, updateBidPlan, updateBidTask } from './bid-collaboration';
import { BidSectionError, saveBidSection } from './bid-sections';
import type { SyncRequest } from './offline-queue';
import { HttpError } from './tenant-route';
import { withTenant } from './tenant-scope';

const conflict = (server: { version: number; fields: Record<string, unknown> } | null) => new HttpError(409, 'Conflit de version.', { server });
const pick = (row: Record<string, unknown>, names: string[]) => Object.fromEntries(names.map(name => [name, row[name] ?? null]));

/** Services answer a stale version with the current row; the device needs the edited fields only. */
async function saved(work: Promise<{ version: number }>, names: string[]) {
  try {
    return { version: (await work).version };
  } catch (error) {
    if (error instanceof HttpError && error.status === 409 && error.extra.server) {
      const row = error.extra.server as Record<string, unknown> & { version: number };
      throw conflict({ version: row.version, fields: pick(row, names) });
    }
    throw error;
  }
}

async function apply(db: PrismaClient, userId: string, input: SyncRequest) {
  const { companyId, draftId, target, expectedVersion } = input;
  switch (input.kind) {
    case 'section':
      return withTenant(db, userId, companyId, 'bid:write', async tx => {
        const result = await saveBidSection(tx, { companyId, bidDraftId: draftId, sectionKey: target, body: input.fields.body, expectedVersion, authorId: userId, origin: 'offline' });
        if (result.conflict) throw conflict(result.server && { version: result.server.version, fields: { body: result.server.body } });
        return { version: result.section.version };
      });
    case 'title':
      return saved(updateBidPlan(db, userId, { companyId, draftId, expectedVersion, ...input.fields }), ['title']);
    case 'task':
      return saved(updateBidTask(db, userId, { companyId, taskId: target, expectedVersion, ...input.fields }), Object.keys(input.fields));
    case 'new_task':
      return { version: (await createBidTask(db, userId, { ...input.fields, id: target, companyId, draftId })).version };
    case 'new_comment':
      await createBidComment(db, userId, { ...input.fields, id: target, companyId, draftId });
      return { version: 1 };
  }
}

/** Saves one offline edit through the same services as the online pages. Safe to repeat. */
export async function applyOfflineEdit(db: PrismaClient, userId: string, input: SyncRequest) {
  if (input.userId !== userId) throw new HttpError(403, 'Ces modifications appartiennent à un autre compte.', { code: 'other_user', userId });
  try {
    return await apply(db, userId, input);
  } catch (error) {
    if (!(error instanceof BidSectionError)) throw error;
    if (error.code === 'draft_locked') throw new HttpError(422, 'La candidature n’est plus en rédaction : ce texte ne peut pas être enregistré.');
    throw new HttpError(404, 'Candidature introuvable.');
  }
}
