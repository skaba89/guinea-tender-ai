'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, TriangleAlert } from 'lucide-react';
import { useCompany } from '@/components/company-context';
import { QueryError } from '@/components/form-parts';
import { KeepOfflineButton } from '@/components/offline/keep-offline-button';
import { Badge } from '@/components/ui/badge';
import { LoadingState, PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import { formatInstant, stageLabels } from '@/lib/labels';
import { AuditPanel } from './audit-panel';
import { CommentsPanel } from './comments-panel';
import { PlanPanel } from './plan-panel';
import { ReviewPanel } from './review-panel';
import { TasksPanel } from './tasks-panel';
import type { BidDetail } from './types';

export function BidDetailPage({ userId, draftId }: { userId: string; draftId: string }) {
  const { companyId } = useCompany();
  const query = useQuery({
    queryKey: ['bid', userId, companyId, draftId],
    queryFn: ({ signal }) => api<BidDetail>(`/api/bids/detail?companyId=${encodeURIComponent(companyId)}&draftId=${encodeURIComponent(draftId)}`, { signal }),
  });
  return (
    <WorkspacePage>
      <Link href="/workspace/bids" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden="true" />Candidatures</Link>
      {query.data ? <Detail companyId={companyId} detail={query.data} reload={query.refetch} />
        : <><PageHeader title="Candidature" />{query.isError ? <QueryError error={query.error} retry={query.refetch} /> : <LoadingState />}</>}
    </WorkspacePage>
  );
}

function Detail({ companyId, detail, reload }: { companyId: string; detail: BidDetail; reload: () => Promise<unknown> }) {
  const names = new Map(detail.people.map(person => [person.id, person.name]));
  const panel = { companyId, detail, nameOf: (id: string) => names.get(id) ?? 'Compte supprimé', reload };
  const { draft, notice } = detail;

  return (
    <>
      <PageHeader title={draft.title} actions={<Badge variant={draft.stage === 'approved' ? 'default' : 'outline'}>{stageLabels[draft.stage] ?? draft.stage}</Badge>}
        description={`Créée par ${panel.nameOf(draft.createdBy)} le ${formatInstant(draft.createdAt)} · version ${draft.version}`} />
      {notice && (
        <section aria-label="Avis" className="space-y-2 rounded-lg border bg-card p-4 text-sm sm:px-5">
          <p>{notice.issuer} · date limite : <strong>{notice.deadlineAt ? formatInstant(notice.deadlineAt) : 'non publiée'}</strong></p>
          <a href={notice.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-primary underline-offset-4 hover:underline">Avis à la source<ExternalLink className="size-3.5" aria-hidden="true" /></a>
          {(notice.changedSinceCreation || notice.status !== 'open') && (
            <p role="alert" className="flex items-start gap-2 text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {notice.status === 'open' ? 'L’avis a été modifié depuis la création de la candidature. Vérifiez la date limite et les exigences.' : 'L’avis n’est plus ouvert selon la dernière collecte.'}
            </p>
          )}
        </section>
      )}
      <KeepOfflineButton userId={detail.me.userId} companyId={companyId} draftId={draft.id} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <TasksPanel {...panel} />
          <CommentsPanel {...panel} />
        </div>
        <div className="min-w-0 space-y-6">
          <ReviewPanel {...panel} />
          <PlanPanel key={draft.version} {...panel} />
          <AuditPanel {...panel} />
        </div>
      </div>
    </>
  );
}
