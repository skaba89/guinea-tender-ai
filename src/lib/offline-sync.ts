import { api, ApiError } from './api-client';
import { settleConflict, settleSaved, toRequest, type Fields, type Scope } from './offline-queue';
import { forgetDraft, purge, readStore, saveSnapshot, updateEntry, type Snapshot } from './offline-store';

export type SyncOutcome = 'done' | 'offline' | 'unauthorized' | 'other_user' | 'retry';
type Saved = { version: number };

export async function refreshSnapshot(scope: Scope, draftId: string) {
  try {
    const snapshot = await api<Snapshot>(`/api/offline/snapshot?companyId=${encodeURIComponent(scope.companyId)}&draftId=${encodeURIComponent(draftId)}`);
    // The session may have changed since this page was opened.
    if (snapshot.userId !== scope.userId) { await purge(snapshot.userId); return; }
    await saveSnapshot(snapshot);
  } catch (error) {
    // Access withdrawn or dossier gone: nothing of it stays on the device.
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) { await forgetDraft(scope, draftId); return; }
    throw error;
  }
}

function outcomeOf(error: unknown): SyncOutcome {
  if (!(error instanceof ApiError)) return 'retry';
  return error.status === 0 ? 'offline' : error.status === 401 ? 'unauthorized' : 'retry';
}

/**
 * Sends the queue in order. Safe to repeat and to interrupt at any point: creations
 * carry their own id and updates the version they started from. One tab at a time.
 */
export async function synchronize(userId: string): Promise<SyncOutcome> {
  const run = async () => {
    const touched = new Map<string, Scope & { draftId: string }>();
    const { queue } = await readStore(userId);
    for (const listed of queue) {
      if (listed.state !== 'pending') continue;
      // Read again when its turn comes: it may have been edited or discarded.
      const entry = (await readStore(userId)).queue.find(item => item.key === listed.key);
      if (entry?.state !== 'pending') continue;
      await updateEntry(entry.key, current => current.revision === entry.revision ? { ...current, sent: entry.fields } : current);
      try {
        const saved = await api<Saved>('/api/bids/sync', { method: 'POST', body: toRequest(entry) });
        await updateEntry(entry.key, current => settleSaved({ ...current, sent: entry.fields }, entry.revision, saved));
        touched.set(entry.draftId, entry);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status === 0 || error.status === 401 || error.status === 429 || error.status >= 500) return outcomeOf(error);
        if (error.body.code === 'other_user') { await purge(String(error.body.userId)); return 'other_user'; }
        if (error.status === 409 && 'server' in error.body) {
          const server = error.body.server as { version: number; fields: Fields } | null;
          await updateEntry(entry.key, current => settleConflict(current, server));
        } else {
          await updateEntry(entry.key, current => ({ ...current, state: 'rejected', sent: null, message: error.message }));
        }
        touched.set(entry.draftId, entry);
      }
    }
    for (const item of touched.values()) {
      try { await refreshSnapshot(item, item.draftId); } catch (error) { return outcomeOf(error); }
    }
    // An edit made during the pass, or one rebased on a newer version, is still waiting.
    return (await readStore(userId)).queue.some(item => item.state === 'pending') ? 'retry' : 'done';
  };
  return navigator.locks ? navigator.locks.request('tender360-offline-sync', { ifAvailable: true }, lock => lock ? run() : 'retry') : run();
}
