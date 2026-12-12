'use client';

import { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { useAction } from '@/components/bids/use-action';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/form-parts';
import { forgetDraft, onStoreChange, readStore } from '@/lib/offline-store';
import { refreshSnapshot } from '@/lib/offline-sync';

type Kept = { savedAt: string; unsent: number } | null;

/** A dossier is copied to the device only when the person asks for it. */
export function KeepOfflineButton({ userId, companyId, draftId }: { userId: string; companyId: string; draftId: string }) {
  const [kept, setKept] = useState<Kept>(null);
  const { busy, error, run } = useAction(async () => undefined);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { snapshots, queue } = await readStore(userId);
      const snapshot = snapshots.find(item => item.companyId === companyId && item.draftId === draftId);
      if (alive) setKept(snapshot ? { savedAt: snapshot.savedAt, unsent: queue.filter(entry => entry.companyId === companyId && entry.draftId === draftId).length } : null);
    };
    load().catch(() => undefined);
    const stop = onStoreChange(() => void load().catch(() => undefined));
    return () => { alive = false; stop(); };
  }, [userId, companyId, draftId]);

  return (
    <div className="space-y-2 rounded-lg border bg-card p-4 text-sm sm:px-5">
      {kept ? (
        <div className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/offline" className="text-primary underline-offset-4 hover:underline">Ouvrir la copie de travail hors connexion</a>
          <Button size="sm" variant="ghost" disabled={busy || kept.unsent > 0} title={kept.unsent ? 'Des modifications ne sont pas encore envoyées' : undefined} onClick={() => run(() => forgetDraft({ userId, companyId }, draftId))}><Trash2 aria-hidden="true" />Retirer de cet appareil</Button>
        </div>
      ) : <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => refreshSnapshot({ userId, companyId }, draftId))}><Download aria-hidden="true" />Garder sur cet appareil</Button>}
      <p className="text-muted-foreground">Textes, tâches et commentaires seulement : ni pièces administratives, ni données financières. La copie est effacée à la déconnexion.</p>
      <FormError message={error} />
    </div>
  );
}
