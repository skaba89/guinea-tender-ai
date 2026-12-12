'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { useCompany } from '@/components/company-context';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, Panel } from '@/components/workspace-ui';
import { ApiError, fetchJson } from '@/lib/fetch-json';
import { workspaceHref, workspacePageExists } from '@/lib/workspace-navigation';

type Draft = { id: string; title: string; stage: string; updatedAt: string };
type ReviewAction = 'request_review' | 'approve' | 'return_to_draft';
export const stageLabels: Record<string, string> = { discovered: 'Repérée', qualified: 'Qualifiée', drafting: 'Brouillon', in_review: 'En validation', approved: 'Approuvée en interne', archived: 'Archivée' };

export function DraftPanel() {
  const { companyId, can } = useCompany();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState('');
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['drafts', companyId], enabled: !!companyId,
    queryFn: () => fetchJson<Draft[]>(`/api/bids/drafts?companyId=${encodeURIComponent(companyId)}`),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['drafts', companyId] });
    void queryClient.invalidateQueries({ queryKey: ['cockpit', companyId] });
  };
  const review = useMutation({
    mutationFn: ({ draft, action }: { draft: Draft; action: ReviewAction }) => fetchJson('/api/bids/review', { method: 'POST', body: { companyId, draftId: draft.id, action } }),
    onSuccess: refresh,
    onError: error => {
      const status = error instanceof ApiError ? error.status : 0;
      toast.error(status === 403 ? 'Votre rôle ne permet pas cette action.' : status === 409 ? 'Action refusée : la candidature a changé d’état, ou vous en êtes l’auteur.' : 'Action non enregistrée. Réessayez.');
      refresh();
    },
  });
  const rename = useMutation({
    mutationFn: ({ draft, title }: { draft: Draft; title: string }) => fetchJson('/api/bids/sync-title', { method: 'POST', body: { companyId, draftId: draft.id, title, baseUpdatedAt: draft.updatedAt } }),
    onSuccess: () => { setEditing(''); refresh(); },
    onError: error => toast.error(error instanceof ApiError && error.status === 409 ? 'Quelqu’un a modifié cette candidature. Rechargez la liste avant de recommencer.' : 'Titre non enregistré. Réessayez.'),
  });
  const busy = review.isPending || rename.isPending;

  return (
    <Panel title="Candidatures" description="L’approbation est interne : rien n’est déposé auprès de l’acheteur."
      actions={workspacePageExists('bids') && <Button asChild variant="outline" size="sm"><Link href={workspaceHref('bids')}>Toutes les candidatures</Link></Button>}>
      {isPending ? <LoadingState /> : isError ? <ErrorState message="Les candidatures n’ont pas pu être chargées." onRetry={() => void refetch()} /> : !data.length ? (
        <EmptyState icon={FolderKanban} title="Aucune candidature">Créez la première depuis une opportunité.</EmptyState>
      ) : (
        <ul className="divide-y">
          {data.map(draft => (
            <li key={draft.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
              {editing === draft.id ? (
                <form className="flex flex-wrap gap-2" onSubmit={event => {
                  event.preventDefault();
                  const title = String(new FormData(event.currentTarget).get('title') ?? '').trim();
                  if (title) rename.mutate({ draft, title });
                }}>
                  <Input name="title" aria-label="Titre de la candidature" defaultValue={draft.title} maxLength={500} required autoFocus disabled={busy} className="min-w-0 flex-1 basis-52" />
                  <Button type="submit" size="sm" disabled={busy}>Enregistrer</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditing('')}>Annuler</Button>
                </form>
              ) : <p className="font-medium break-words">{draft.title}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={draft.stage === 'approved' ? 'default' : 'outline'}>{stageLabels[draft.stage] ?? draft.stage}</Badge>
                {draft.stage === 'drafting' && can('bid:write') && editing !== draft.id && <>
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(draft.id)}><Pencil aria-hidden="true" />Renommer</Button>
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => review.mutate({ draft, action: 'request_review' })}>Demander une validation</Button>
                </>}
                {draft.stage === 'in_review' && can('bid:approve') && <>
                  <Button type="button" size="sm" disabled={busy} onClick={() => review.mutate({ draft, action: 'approve' })}>Approuver</Button>
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => review.mutate({ draft, action: 'return_to_draft' })}>Renvoyer en brouillon</Button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
