'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueueEntry } from '@/lib/offline-queue';
import { onStoreChange, purge, readStore, type Snapshot } from '@/lib/offline-store';
import { refreshSnapshot, synchronize, type SyncOutcome } from '@/lib/offline-sync';

const FIRST_DELAY = 1500;
const LONGEST_DELAY = 5 * 60 * 1000;

type Device = { snapshots: Snapshot[]; queue: QueueEntry[] };

/**
 * Keeps the service worker, the stored data and the queue in step with the server.
 * userId comes from the session; null is the offline page, which has no session and
 * works with the person whose data is on the device.
 */
export function useOfflineSync(userId: string | null) {
  const [device, setDevice] = useState<Device | null>(null);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [outcome, setOutcome] = useState<SyncOutcome>('done');
  const [unavailable, setUnavailable] = useState(false);
  const running = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const delay = useRef(FIRST_DELAY);

  const run = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (running.current) return;
    running.current = true;
    try {
      const { snapshots, queue } = await readStore(userId);
      const owner = userId ?? snapshots[0]?.userId ?? queue[0]?.userId;
      if (!owner || !queue.some(entry => entry.state === 'pending')) return;
      setSyncing(true);
      const result = await synchronize(owner);
      setOutcome(result);
      if (result === 'done') delay.current = FIRST_DELAY;
      if (result === 'retry' || result === 'offline') {
        timer.current = setTimeout(() => void runAgain.current(), delay.current);
        delay.current = Math.min(delay.current * 2, LONGEST_DELAY);
      }
    } finally {
      running.current = false;
      setSyncing(false);
    }
  }, [userId]);
  const runAgain = useRef(run);

  useEffect(() => {
    runAgain.current = run;
    let alive = true;
    const load = async () => {
      const next = await readStore(userId);
      if (!alive) return;
      setDevice(next);
      if (!running.current && !timer.current && next.queue.some(entry => entry.state === 'pending')) timer.current = setTimeout(() => void run(), FIRST_DELAY);
    };
    const start = async () => {
      if (userId) await purge(userId);
      await load();
      void run();
    };
    const connection = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) { delay.current = FIRST_DELAY; void run(); }
    };
    setOnline(navigator.onLine);
    start().catch(() => { if (alive) setUnavailable(true); });
    const stop = onStoreChange(() => void load().catch(() => undefined));
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then(() => navigator.serviceWorker.ready).then(registration => registration.active?.postMessage('refresh-shell')).catch(() => undefined);
    }
    return () => {
      alive = false;
      stop();
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
    };
  }, [run, userId]);

  return { device, online, syncing, outcome, unavailable, run };
}

/** Downloads again every dossier kept on the device, which also checks that access still exists. */
export async function refreshAll(snapshots: Snapshot[]) {
  for (const snapshot of snapshots) await refreshSnapshot(snapshot, snapshot.draftId);
}
