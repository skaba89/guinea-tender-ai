import { mergeEdit, MAX_QUEUE, entryKey, type Edit, type QueueEntry, type Scope } from './offline-queue';

// IndexedDB storage. Every key starts with the user and the company, and every
// function takes the scope it works in: one person never reads another's work.

const DATABASE = 'tender360-offline';
export type SnapshotTask = { id: string; parentId: string | null; title: string; description: string; status: string; dueOn: string | null; assigneeId: string | null; version: number };
export type Snapshot = Scope & {
  draftId: string;
  companyName: string;
  draft: { title: string; stage: string; version: number; canWrite: boolean };
  sections: { sectionKey: string; title: string; body: string; version: number }[];
  tasks: SnapshotTask[];
  comments: { id: string; author: string; body: string; taskId: string | null; createdAt: string }[];
  people: { id: string; name: string }[];
  savedAt: string;
};

const asPromise = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

let opening: Promise<IDBDatabase> | null = null;
function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('snapshots', { keyPath: ['userId', 'companyId', 'draftId'] });
      request.result.createObjectStore('queue', { keyPath: 'key' });
    };
    request.onsuccess = () => {
      // Closed by the browser when storage is cleared (logout): reopen on next use.
      request.result.onclose = () => { opening = null; };
      request.result.onversionchange = () => { request.result.close(); opening = null; };
      resolve(request.result);
    };
    request.onerror = () => { opening = null; reject(request.error); };
  });
  return opening;
}

async function transaction<T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const tx = (await open()).transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
  const finished = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Storage unavailable'));
  });
  finished.catch(() => undefined);
  try {
    const result = await work(tx);
    await finished;
    return result;
  } catch (error) {
    try { tx.abort(); } catch { /* already finished */ }
    throw error;
  }
}

// Other tabs, and other components of this one, redraw when the store changes.
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(DATABASE);
const listeners = new Set<() => void>();
channel?.addEventListener('message', () => listeners.forEach(listener => listener()));
function changed() {
  listeners.forEach(listener => listener());
  channel?.postMessage('changed');
}
export function onStoreChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const inScope = (scope: { userId: string; companyId?: string }) => (row: Scope) => row.userId === scope.userId && (scope.companyId === undefined || row.companyId === scope.companyId);

/** userId null: the offline page without a network, which shows the data left on this device. */
export function readStore(userId: string | null) {
  return transaction(['snapshots', 'queue'], 'readonly', async tx => {
    const snapshots = await asPromise<Snapshot[]>(tx.objectStore('snapshots').getAll());
    const queue = await asPromise<QueueEntry[]>(tx.objectStore('queue').getAll());
    const mine = (row: Scope) => userId === null || row.userId === userId;
    return { snapshots: snapshots.filter(mine), queue: queue.filter(mine).sort((a, b) => a.seq - b.seq) };
  });
}

export async function saveSnapshot(snapshot: Snapshot) {
  await transaction(['snapshots'], 'readwrite', tx => asPromise(tx.objectStore('snapshots').put(snapshot)));
  changed();
}

export async function forgetDraft(scope: Scope, draftId: string) {
  await transaction(['snapshots', 'queue'], 'readwrite', async tx => {
    await asPromise(tx.objectStore('snapshots').delete([scope.userId, scope.companyId, draftId]));
    for (const entry of await asPromise<QueueEntry[]>(tx.objectStore('queue').getAll())) {
      if (inScope(scope)(entry) && entry.draftId === draftId) await asPromise(tx.objectStore('queue').delete(entry.key));
    }
  });
  changed();
}

/** Removes everything, or everything that belongs to someone else than `keepUserId`. */
export async function purge(keepUserId: string | null) {
  const removed = await transaction(['snapshots', 'queue'], 'readwrite', async tx => {
    let count = 0;
    for (const name of ['snapshots', 'queue']) {
      const store = tx.objectStore(name);
      const keys = await asPromise(store.getAllKeys());
      const rows = await asPromise<Scope[]>(store.getAll());
      for (const [index, row] of rows.entries()) if (row.userId !== keepUserId) { await asPromise(store.delete(keys[index])); count += 1; }
    }
    return count;
  });
  if (removed) changed();
}

export async function enqueue(edit: Edit) {
  const entry = await transaction(['queue'], 'readwrite', async tx => {
    const store = tx.objectStore('queue');
    const all = await asPromise<QueueEntry[]>(store.getAll());
    const existing = all.find(item => item.key === entryKey(edit)) ?? null;
    if (!existing && all.filter(inScope(edit)).length >= MAX_QUEUE) throw new Error('Trop de modifications en attente sur cet appareil. Synchronisez avant de continuer.');
    const next = mergeEdit(existing, edit, Math.max(0, ...all.map(item => item.seq)) + 1);
    await asPromise(store.put(next));
    return next;
  });
  changed();
  return entry;
}

/** Reads the current entry and replaces it in one transaction: typing during a request is not lost. */
export async function updateEntry(key: string, change: (current: QueueEntry) => QueueEntry | null) {
  await transaction(['queue'], 'readwrite', async tx => {
    const store = tx.objectStore('queue');
    const current = await asPromise<QueueEntry | undefined>(store.get(key));
    if (!current) return;
    const next = change(current);
    if (next) await asPromise(store.put(next));
    else await asPromise(store.delete(key));
  });
  changed();
}
