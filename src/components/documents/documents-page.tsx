'use client';

import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { useCompany } from '@/components/company-context';
import { JobList } from '@/components/documents/job-list';
import { PreparationForm } from '@/components/documents/preparation-form';
import type { DocumentList, Preparation } from '@/components/documents/types';
import { NativeSelect } from '@/components/native-select';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorState, LoadingState, PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';

export function DocumentsPage() {
  const { companyId, can } = useCompany();
  const queryClient = useQueryClient();
  // The address holds the choice, under the name used by the memoir and the tender pages.
  const chosen = useSearchParams().get('draft') ?? '';
  const choose = (id: string) => window.history.replaceState(null, '', `?draft=${encodeURIComponent(id)}`);
  const allowed = can('bid:write'), scope = `companyId=${encodeURIComponent(companyId)}`;
  const list = useQuery({
    queryKey: ['documents', companyId], enabled: allowed, queryFn: ({ signal }) => api<DocumentList>(`/api/documents?${scope}`, { signal }),
    // Only while something is being produced.
    refetchInterval: query => query.state.data?.jobs.some(job => job.status === 'queued' || job.status === 'running') ? query.state.data.delay ? 10_000 : 2000 : false,
  });
  const bids = list.data?.bids ?? [], known = bids.some(bid => bid.id === chosen), bidDraftId = (known ? chosen : bids[0]?.id) ?? '';
  const preparation = useQuery({
    queryKey: ['document-preparation', companyId, bidDraftId], enabled: allowed && bidDraftId !== '', staleTime: 0,
    queryFn: ({ signal }) => api<Preparation>(`/api/documents/preparation?${scope}&bidDraftId=${encodeURIComponent(bidDraftId)}`, { signal }),
  });
  const reload = () => queryClient.invalidateQueries({ queryKey: ['documents', companyId] });

  return (
    <WorkspacePage>
      <PageHeader title="Dossier de candidature" description="Mémoire, lettre, matrice de conformité, offre financière et pièces du coffre, en Word, Excel et PDF. Aucun envoi à l’acheteur n’est effectué." />
      {!allowed && <EmptyState icon={FileText} title="Accès réservé">Votre rôle ne permet pas de produire des documents.</EmptyState>}
      {allowed && list.isPending && <LoadingState label="Chargement des candidatures…" />}
      {list.isError && <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />}
      {list.data && bids.length === 0 && <EmptyState icon={FileText} title="Aucune candidature">Créez d’abord une candidature à partir d’une opportunité.</EmptyState>}
      {bids.length > 0 && (
        <div className="max-w-xl space-y-2">
          <Label htmlFor="document-bid">Candidature</Label>
          <NativeSelect id="document-bid" value={bidDraftId} onChange={event => choose(event.target.value)}>{bids.map(bid => <option key={bid.id} value={bid.id}>{bid.title}</option>)}</NativeSelect>
          {chosen && !known && <p role="status" className="text-sm text-amber-700">La candidature demandée n’est pas disponible dans cette entreprise. Voici la plus récente.</p>}
        </div>
      )}
      {bidDraftId && preparation.isPending && <LoadingState label="Lecture du contenu de la candidature…" />}
      {preparation.isError && <ErrorState message={errorMessage(preparation.error)} onRetry={() => void preparation.refetch()} />}
      {preparation.data && <PreparationForm key={bidDraftId} companyId={companyId} preparation={preparation.data} onRequested={reload} />}
      {list.data && <JobList companyId={companyId} jobs={list.data.jobs} delay={list.data.delay} onChanged={reload} />}
    </WorkspacePage>
  );
}
