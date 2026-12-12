'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { FormError } from '@/components/form-parts';
import { errorMessage } from '@/lib/api-client';
import { taskLabels } from '@/lib/labels';
import { resolveConflict, type QueueEntry, type Resolution } from '@/lib/offline-queue';
import { updateEntry } from '@/lib/offline-store';

const kindLabels: Record<QueueEntry['kind'], string> = { section: 'Section du mémoire', title: 'Titre de la candidature', task: 'Tâche', new_task: 'Nouvelle tâche', new_comment: 'Commentaire' };
const fieldLabels: Record<string, string> = { body: 'Texte', title: 'Titre', description: 'Précisions', status: 'État', dueOn: 'Échéance', assigneeId: 'Attribution', parentId: 'Tâche principale', taskId: 'Tâche' };
const mergeable = new Set(['body', 'title', 'description']);
const show = (name: string, value: string | null | undefined) => name === 'status' && value ? taskLabels[value] ?? value : value || '(vide)';

export function ConflictPanel({ entry, title }: { entry: QueueEntry; title: string }) {
  const names = Object.keys(entry.fields);
  const [merged, setMerged] = useState(() => Object.fromEntries(names.filter(name => mergeable.has(name)).map(name => [name, entry.fields[name] ?? ''])));
  const [error, setError] = useState<string | null>(null);

  async function decide(change: (current: QueueEntry) => QueueEntry | null) {
    try { await updateEntry(entry.key, change); } catch (failure) { setError(errorMessage(failure)); }
  }
  const resolve = (resolution: Resolution) => decide(current => resolveConflict(current, resolution));

  return (
    <section role="alert" className="space-y-4 rounded-lg border border-destructive/50 bg-card p-5" aria-label={`Décision à prendre : ${kindLabels[entry.kind]}`}>
      <div>
        <h2 className="break-words font-semibold">{kindLabels[entry.kind]} · {title}</h2>
        <p className="text-sm text-muted-foreground">{entry.state === 'conflict'
          ? entry.message ?? 'Une autre personne a modifié le même contenu pendant que vous travailliez. Rien n’a été écrasé.'
          : `Le serveur a refusé cette modification : ${entry.message}`}</p>
      </div>
      {names.map(name => (
        <div key={name} className="grid gap-3 text-sm md:grid-cols-2">
          <div className="min-w-0 space-y-1"><p className="font-medium">{fieldLabels[name] ?? name} · votre version</p><p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3">{show(name, entry.fields[name])}</p></div>
          {entry.server && <div className="min-w-0 space-y-1"><p className="font-medium">{fieldLabels[name] ?? name} · version du serveur</p><p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3">{show(name, entry.server.fields[name])}</p></div>}
          {entry.server && mergeable.has(name) && (
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor={`merge-${entry.key}-${name}`}>Fusion manuelle</Label>
              <Textarea id={`merge-${entry.key}-${name}`} className="min-h-28" value={merged[name]} onChange={event => setMerged(current => ({ ...current, [name]: event.target.value }))} />
            </div>
          )}
        </div>
      ))}
      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        {entry.server ? (
          <>
            <Button size="sm" onClick={() => resolve({ choice: 'mine' })}>Garder ma version</Button>
            <Button size="sm" variant="outline" onClick={() => resolve({ choice: 'server' })}>Garder la version du serveur</Button>
            {Object.keys(merged).length > 0 && <Button size="sm" variant="outline" onClick={() => resolve({ choice: 'merged', fields: merged })}>Enregistrer la fusion</Button>}
          </>
        ) : (
          <>
            {entry.state === 'rejected' && <Button size="sm" onClick={() => decide(current => ({ ...current, state: 'pending', message: null, revision: current.revision + 1 }))}>Réessayer</Button>}
            <Button size="sm" variant="outline" onClick={() => decide(() => null)}>Abandonner cette modification</Button>
          </>
        )}
      </div>
    </section>
  );
}
