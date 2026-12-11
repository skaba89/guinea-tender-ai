import { queueOfflineSection, type OfflineSectionEdit } from './offline-section-queue';

const DATABASE = 'tender360-offline-sections';
const STORE = 'sections';

type Store = {
  put(key: string, value: OfflineSectionEdit): Promise<void>;
  clearUser(userId: string): Promise<void>;
};

function keyOf(entry: OfflineSectionEdit) {
  return `${entry.userId}\0${entry.companyId}\0${entry.draftId}\0${entry.sectionId}`;
}

export function memorySectionStore(): Store & { values: Map<string, OfflineSectionEdit> } {
  const values = new Map<string, OfflineSectionEdit>();
  return {
    values,
    async put(key, value) { values.set(key, value); },
    async clearUser(userId) {
      for (const key of values.keys()) if (key.startsWith(`${userId}\0`)) values.delete(key);
    },
  };
}

export async function openIndexedDbSectionStore(factory: Pick<IDBFactory, 'open'>): Promise<Store> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB unavailable'));
  });
  const run = <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, finish: (value: T) => void) => void) => new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const store = transaction.objectStore(STORE);
    let value: T;
    work(store, next => { value = next; });
    transaction.oncomplete = () => resolve(value);
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
  });
  return {
    async put(key, value) { await run<void>('readwrite', store => { store.put(value, key); }); },
    async clearUser(userId) {
      await run<void>('readwrite', (store, finish) => {
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
          const current = cursor.result;
          if (!current) { finish(undefined as void); return; }
          if (String(current.key).startsWith(`${userId}\0`)) current.delete();
          current.continue();
        };
      });
    },
  };
}

export async function rememberOfflineSection(raw: unknown, scope: { companyId: string; userId: string }, store: Store) {
  const [entry] = queueOfflineSection([], raw, scope);
  await store.put(keyOf(entry), entry);
  return entry;
}

export async function forgetOfflineUser(userId: string, store: Store) {
  if (!userId.trim()) throw new Error('Invalid user');
  await store.clearUser(userId);
}
