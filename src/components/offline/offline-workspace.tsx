'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FolderOpen, Trash2 } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadingState } from '@/components/workspace-ui';
import { SyncStatus } from '@/components/offline-sync-indicator';
import { stageLabels } from '@/lib/labels';
import type { QueueEntry } from '@/lib/offline-queue';
import { purge } from '@/lib/offline-store';
import { ConflictPanel } from './conflict-panel';
import { OfflineDraft } from './offline-draft';
import { refreshAll, useOfflineSync } from './use-offline-sync';

export function OfflineWorkspace() {
  const sync = useOfflineSync(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [erasing, setErasing] = useState(false);
  const { device, online } = sync;

  // Once per connection: newest texts, and proof that access to each dossier remains.
  const refreshed = useRef(false);
  useEffect(() => {
    if (!online) { refreshed.current = false; return; }
    if (!device || refreshed.current) return;
    refreshed.current = true;
    refreshAll(device.snapshots).catch(() => undefined);
  }, [device, online]);

  const snapshot = device?.snapshots.find(item => item.draftId === selected) ?? device?.snapshots[0];
  const blocked = device?.queue.filter(entry => entry.state !== 'pending') ?? [];

  function titleOf(entry: QueueEntry) {
    const copy = device?.snapshots.find(item => item.draftId === entry.draftId);
    const part = entry.kind === 'section' ? copy?.sections.find(section => section.sectionKey === entry.target)?.title
      : entry.kind === 'task' ? copy?.tasks.find(task => task.id === entry.target)?.title : undefined;
    return [part, copy?.draft.title ?? 'Candidature'].filter(Boolean).join(' · ');
  }

  return (
    <main className="min-h-screen bg-muted/40">
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6"><SyncStatus sync={sync} /></div>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
          <div className="space-y-1">
            {online && (
              // eslint-disable-next-line @next/next/no-html-link-for-pages
              <a href="/workspace/bids" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden="true" />Candidatures</a>
            )}
            <h1 className="text-2xl font-semibold">Travail hors connexion</h1>
            <p className="text-sm text-muted-foreground">Copies conservées sur cet appareil. Chaque modification est gardée ici, puis envoyée dès que la connexion revient.</p>
          </div>
          {device && (device.snapshots.length > 0 || device.queue.length > 0) && <Button variant="outline" size="sm" onClick={() => setErasing(true)}><Trash2 aria-hidden="true" />Effacer de cet appareil</Button>}
        </header>

        {!device && !sync.unavailable && <LoadingState />}
        {blocked.map(entry => <ConflictPanel key={`${entry.key}:${entry.revision}:${entry.server?.version ?? ''}`} entry={entry} title={titleOf(entry)} />)}
        {device && !snapshot && <EmptyState icon={FolderOpen} title="Aucune candidature sur cet appareil">Connecté, ouvrez une candidature et choisissez « Garder sur cet appareil ».</EmptyState>}
        {device && snapshot && (
          <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <nav aria-label="Candidatures conservées" className="space-y-1">
              {device.snapshots.map(item => (
                <button key={item.draftId} type="button" aria-current={item === snapshot} onClick={() => setSelected(item.draftId)} className={`block w-full rounded-md border px-3 py-2 text-left text-sm ${item === snapshot ? 'border-primary bg-accent' : 'bg-card hover:bg-accent'}`}>
                  <span className="block break-words font-medium">{item.draft.title}</span>
                  <span className="text-muted-foreground">{item.companyName} · {stageLabels[item.draft.stage] ?? item.draft.stage}</span>
                </button>
              ))}
            </nav>
            <OfflineDraft key={snapshot.draftId} snapshot={snapshot} queue={device.queue.filter(entry => entry.draftId === snapshot.draftId && entry.companyId === snapshot.companyId)} />
          </div>
        )}
      </div>

      <AlertDialog open={erasing} onOpenChange={setErasing}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Effacer les copies de cet appareil ?</AlertDialogTitle>
            <AlertDialogDescription>{device?.queue.length ? `${device.queue.length} modification(s) non envoyée(s) seront définitivement perdues.` : 'Aucune modification n’est en attente : rien ne sera perdu.'} Ce qui est enregistré sur le serveur ne change pas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => void purge(null)}>Effacer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
