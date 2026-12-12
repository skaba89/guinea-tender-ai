'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderPlus, Radar } from 'lucide-react';
import { toast } from 'sonner';
import { useCompany } from '@/components/company-context';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyState, ErrorState, LoadingState, Panel } from '@/components/workspace-ui';
import { ApiError, fetchJson } from '@/lib/fetch-json';
import { filterRadar } from '@/lib/radar-filter';
import { workspaceHref, workspacePageExists } from '@/lib/workspace-navigation';

type Priority = 'HIGH' | 'MEDIUM' | 'LOW' | 'REVIEW';
type Opportunity = { observationId: string; sourceId: string; externalReference: string; title: string; score: number; priority: Priority; remainingDays: number | null };
const priorityLabels: Record<Priority, string> = { HIGH: 'Élevée', MEDIUM: 'Moyenne', LOW: 'Faible', REVIEW: 'À vérifier' };
const SHORT_LIST = 6;

export function useOpportunities(companyId: string) {
  return useQuery({
    queryKey: ['opportunities', companyId], enabled: !!companyId,
    queryFn: () => fetchJson<{ opportunities: Opportunity[] }>(`/api/companies/opportunities?companyId=${encodeURIComponent(companyId)}`).then(data => data.opportunities),
  });
}

export function OpportunityPanel() {
  const { companyId, can } = useCompany();
  const { data, isPending, isError, refetch } = useOpportunities(companyId);
  const queryClient = useQueryClient();
  const [query, setQuery] = useState(''), [priority, setPriority] = useState('all'), [showAll, setShowAll] = useState(false);

  const createDraft = useMutation({
    mutationFn: (opportunity: Opportunity) => fetchJson('/api/bids/drafts', { method: 'POST', body: { companyId, title: opportunity.title.slice(0, 500), observationId: opportunity.observationId } }),
    onSuccess: () => {
      toast.success('Candidature créée.');
      void queryClient.invalidateQueries({ queryKey: ['drafts', companyId] });
      void queryClient.invalidateQueries({ queryKey: ['cockpit', companyId] });
    },
    onError: error => toast.error(error instanceof ApiError && error.status === 409 ? 'Cet avis n’est plus ouvert ou a été mis à jour.' : 'La candidature n’a pas été créée. Réessayez.'),
  });

  const matches = filterRadar(data ?? [], query, priority, 'all');
  const shown = showAll ? matches : matches.slice(0, SHORT_LIST);
  return (
    <Panel
      title="Opportunités à examiner"
      description="Classées selon votre profil. L’éligibilité reste à vérifier dans l’avis."
      actions={workspacePageExists('opportunities') && <Button asChild variant="outline" size="sm"><Link href={workspaceHref('opportunities')}>Toutes les opportunités</Link></Button>}
    >
      {isPending ? <LoadingState /> : isError ? <ErrorState message="Les opportunités n’ont pas pu être chargées." onRetry={() => void refetch()} /> : !data.length ? (
        <EmptyState icon={Radar} title="Aucun avis collecté pour le moment">Les avis apparaissent ici après la prochaine collecte des sources publiques.</EmptyState>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <div className="space-y-1.5"><Label htmlFor="opportunity-query">Rechercher</Label><Input id="opportunity-query" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Titre, référence ou source" /></div>
            <div className="space-y-1.5"><Label htmlFor="opportunity-priority">Priorité</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger id="opportunity-priority" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Toutes</SelectItem>{Object.entries(priorityLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          {!matches.length ? <p className="text-sm text-muted-foreground">Aucun avis ne correspond à ces filtres.</p> : (
            <ul className="divide-y">
              {shown.map(item => (
                <li key={item.observationId} className="grid gap-3 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium break-words">{item.title}</p>
                    <p className="text-sm break-words text-muted-foreground">{item.sourceId} · {item.externalReference}</p>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <Badge variant={item.priority === 'HIGH' ? 'default' : 'outline'}>{priorityLabels[item.priority]}</Badge>
                      <span className="tabular-nums">{item.score}/100</span>
                      <span>{item.remainingDays === null ? 'Échéance inconnue' : item.remainingDays < 0 ? 'Échéance dépassée' : `${item.remainingDays} j restants`}</span>
                    </p>
                  </div>
                  {can('bid:write') && (
                    <Button type="button" variant="outline" size="sm" className="justify-self-start" aria-label={`Créer une candidature : ${item.title}`}
                      disabled={createDraft.isPending || item.priority === 'REVIEW'} onClick={() => createDraft.mutate(item)}>
                      <FolderPlus aria-hidden="true" />Créer une candidature
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {matches.length > SHORT_LIST && <Button type="button" variant="ghost" size="sm" onClick={() => setShowAll(value => !value)}>{showAll ? 'Réduire la liste' : `Afficher les ${matches.length} avis`}</Button>}
        </div>
      )}
    </Panel>
  );
}
