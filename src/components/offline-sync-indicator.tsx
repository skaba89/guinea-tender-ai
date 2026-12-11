'use client';

import { useEffect, useState } from 'react';
import { CloudOff, CloudUpload, RefreshCw } from 'lucide-react';

type SyncState = 'online' | 'offline' | 'queued';

export function OfflineSyncIndicator({ queued = 0 }: { queued?: number }) {
  const [state, setState] = useState<SyncState>('online');

  useEffect(() => {
    const read = () => setState(navigator.onLine ? (queued > 0 ? 'queued' : 'online') : 'offline');
    read();
    window.addEventListener('online', read);
    window.addEventListener('offline', read);
    return () => {
      window.removeEventListener('online', read);
      window.removeEventListener('offline', read);
    };
  }, [queued]);

  const label = state === 'offline'
    ? 'Hors ligne. Les brouillons de sections restent sur cet appareil.'
    : state === 'queued'
      ? `${queued} modification${queued > 1 ? 's' : ''} en attente de synchronisation.`
      : 'Connecté. Aucune modification en attente.';
  const Icon = state === 'offline' ? CloudOff : state === 'queued' ? CloudUpload : RefreshCw;

  return (
    <p className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm text-card-foreground" role="status">
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </p>
  );
}
