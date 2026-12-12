'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, FolderKanban, ListTodo, UserRound } from 'lucide-react';
import { useCompany } from '@/components/company-context';
import { QueryError } from '@/components/form-parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadingState, PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import { formatDay, formatInstant, stageLabels } from '@/lib/labels';
import { workspaceHref, workspacePageExists } from '@/lib/workspace-navigation';

type DraftSummary = {
  id: string; title: string; stage: string; issuer: string | null; deadlineAt: string | null; internalDueOn: string | null;
  responsibleName: string | null; openTasks: number;
};

export function BidList({ userId }: { userId: string }) {
  return (
    <WorkspacePage className="max-w-5xl">
      <PageHeader title="Candidatures" description="Préparation, revue et approbation interne. Rien n’est déposé auprès de l’acheteur depuis cette application." />
      <Drafts userId={userId} />
    </WorkspacePage>
  );
}

function Drafts({ userId }: { userId: string }) {
  const { companyId } = useCompany();
  const drafts = useQuery({
    queryKey: ['bids', userId, companyId],
    queryFn: ({ signal }) => api<DraftSummary[]>(`/api/bids/drafts?companyId=${encodeURIComponent(companyId)}`, { signal }),
  });
  if (drafts.isPending) return <LoadingState />;
  if (drafts.isError) return <QueryError error={drafts.error} retry={drafts.refetch} />;
  if (!drafts.data.length) {
    const opportunities = workspacePageExists('opportunities') ? workspaceHref('opportunities') : workspaceHref('');
    return <EmptyState icon={FolderKanban} title="Aucune candidature" action={<Button asChild variant="outline"><Link href={opportunities}>Voir les opportunités</Link></Button>}>Une candidature se crée à partir d’un avis encore ouvert.</EmptyState>;
  }

  return (
    <ul className="divide-y rounded-lg border bg-card">
      {drafts.data.map(draft => (
        <li key={draft.id}>
          <Link href={`/workspace/bids/${encodeURIComponent(draft.id)}`} className="block space-y-2 p-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium break-words">{draft.title}</p>
                {draft.issuer && <p className="text-sm text-muted-foreground">{draft.issuer}</p>}
              </div>
              <Badge variant={draft.stage === 'approved' ? 'default' : 'outline'}>{stageLabels[draft.stage] ?? draft.stage}</Badge>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5"><UserRound className="size-4" aria-hidden="true" />{draft.responsibleName ?? 'Sans responsable'}</span>
              <span className="flex items-center gap-1.5"><ListTodo className="size-4" aria-hidden="true" />{draft.openTasks === 0 ? 'Aucune tâche ouverte' : draft.openTasks === 1 ? '1 tâche ouverte' : `${draft.openTasks} tâches ouvertes`}</span>
              {draft.internalDueOn && <span className="flex items-center gap-1.5"><CalendarClock className="size-4" aria-hidden="true" />Échéance interne : {formatDay(draft.internalDueOn)}</span>}
              {draft.deadlineAt && <span className="flex items-center gap-1.5"><CalendarClock className="size-4" aria-hidden="true" />Date limite : {formatInstant(draft.deadlineAt)}</span>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
