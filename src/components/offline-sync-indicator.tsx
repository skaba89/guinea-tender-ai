'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CloudOff, CloudUpload, Loader2, TriangleAlert } from 'lucide-react';
import { api } from '@/lib/api-client';
import { useOfflineSync } from './offline/use-offline-sync';

type Sync = ReturnType<typeof useOfflineSync>;

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/**
 * Mounted by the workspace shell on every page, where it also runs the synchronisation.
 * Says nothing while this device holds no copy and the network is there. Asks the server who is signed in, because the stored data belongs to one person.
 */
export function OfflineSyncIndicator() {
  // undefined: not known yet. null: no network, so the person whose data is on this device.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const abort = new AbortController();
    api<{ userId: string }>('/api/offline/identity', { signal: abort.signal }).then(session => setUserId(session.userId)).catch(() => { if (!abort.signal.aborted) setUserId(null); });
    return () => abort.abort();
  }, []);
  return userId === undefined ? null : <ShellStatus key={userId ?? ''} userId={userId} />;
}

function ShellStatus({ userId }: { userId: string | null }) {
  const sync = useOfflineSync(userId);
  const used = Boolean(sync.device?.snapshots.length || sync.device?.queue.length);
  if (!used && sync.online) return null;
  return <div className="px-4 pt-4 sm:px-6 lg:px-8"><SyncStatus sync={sync} link={used} /></div>;
}

export function SyncStatus({ sync, link = false }: { sync: Sync; link?: boolean }) {
  const queue = sync.device?.queue ?? [];
  const pending = queue.filter(entry => entry.state === 'pending').length;
  const blocked = queue.length - pending;
  const waiting = plural(pending, 'modification en attente', 'modifications en attente');

  let Icon = CheckCircle2, text = 'Connecté. Aucune modification en attente.', spin = false;
  if (sync.unavailable) [Icon, text] = [TriangleAlert, 'Ce navigateur ne permet pas le stockage local : le travail hors connexion est indisponible.'];
  else if (blocked) [Icon, text] = [TriangleAlert, `${plural(blocked, 'modification demande', 'modifications demandent')} votre décision.${pending ? ` ${waiting}.` : ''}`];
  else if (!sync.online) [Icon, text] = [CloudOff, pending ? `Hors connexion. ${waiting}, conservée${pending > 1 ? 's' : ''} sur cet appareil.` : 'Hors connexion. Vos modifications seront conservées sur cet appareil.'];
  else if (sync.outcome === 'unauthorized' && pending) [Icon, text] = [TriangleAlert, `Session expirée. ${waiting} : reconnectez-vous avec le même compte pour les envoyer.`];
  else if (sync.syncing) [Icon, text, spin] = [Loader2, 'Synchronisation en cours.', true];
  else if (pending) [Icon, text] = [CloudUpload, `${waiting} d’envoi.`];

  return (
    <div role="status" data-sync={blocked ? 'blocked' : pending ? 'pending' : sync.online ? 'clean' : 'offline'} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border bg-card px-3 py-2 text-sm text-card-foreground">
      <Icon className={`size-4 shrink-0 ${spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span className="min-w-0 flex-1">{text}</span>
      {/* A plain link: the offline page must be loaded as a document to work without a network. */}
      {link && <a href="/offline" className="text-primary underline-offset-4 hover:underline">Travail hors connexion</a>}
    </div>
  );
}
