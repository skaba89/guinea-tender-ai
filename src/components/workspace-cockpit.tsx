'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CircleCheck, FileWarning, ListTodo, Stamp } from 'lucide-react';
import { CompanyDeadlinePanel } from '@/components/company-deadline-panel';
import { CompanyUsagePanel } from '@/components/company-usage-panel';
import { useCompany } from '@/components/company-context';
import { DraftPanel, stageLabels } from '@/components/draft-panel';
import { OpportunityPanel, useOpportunities } from '@/components/opportunity-panel';
import { ErrorState, LoadingState, PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import type { CompanyCockpit } from '@/lib/company-cockpit';
import { fetchJson } from '@/lib/fetch-json';
import { workspaceHref, workspacePageExists } from '@/lib/workspace-navigation';

const date = (value: string) => new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Africa/Conakry' });
const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

function Figure({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div className="bg-card p-4 sm:p-5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold tabular-nums">{value ?? <span aria-label="Indisponible">–</span>}</dd>
    </div>
  );
}

function ActionList({ cockpit }: { cockpit: CompanyCockpit }) {
  const { awaitingMyApproval, deadlines, tasks, documents } = cockpit;
  const soon = deadlines.filter(item => Date.parse(item.dueAt) - Date.parse(cockpit.generatedAt) < 7 * 86400000);
  const actions = [
    awaitingMyApproval ? { icon: Stamp, text: `${plural(awaitingMyApproval, 'candidature attend', 'candidatures attendent')} votre validation`, page: 'bids' } : null,
    ...soon.map(item => ({ icon: CalendarClock, text: `${item.title} : ${item.internal ? 'échéance interne' : 'date limite de l’avis'} ${item.overdue ? 'dépassée depuis le' : 'le'} ${date(item.dueAt)}`, page: 'bids' })),
    tasks.overdue ? { icon: ListTodo, text: `${plural(tasks.overdue, 'tâche en retard', 'tâches en retard')}`, page: 'bids' } : null,
    tasks.dueSoon ? { icon: ListTodo, text: `${plural(tasks.dueSoon, 'tâche à terminer', 'tâches à terminer')} sous 7 jours`, page: 'bids' } : null,
    documents?.expired ? { icon: FileWarning, text: `${plural(documents.expired, 'pièce administrative expirée', 'pièces administratives expirées')}`, page: 'vault' } : null,
    documents?.expiring ? { icon: FileWarning, text: `${plural(documents.expiring, 'pièce administrative expire', 'pièces administratives expirent')} sous 30 jours`, page: 'vault' } : null,
  ].filter(item => item !== null);
  if (!actions.length) return <p className="flex items-center gap-2 text-sm"><CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />Aucune action urgente enregistrée.</p>;
  return (
    <ul className="divide-y">
      {actions.map(({ icon: Icon, text, page }) => (
        <li key={text} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
          <Icon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-sm break-words">{text}</p>
          {workspacePageExists(page) && <Link href={workspaceHref(page)} className="text-sm font-medium text-primary underline underline-offset-4" aria-label={`Ouvrir : ${text}`}>Ouvrir</Link>}
        </li>
      ))}
    </ul>
  );
}

export function WorkspaceCockpit() {
  const { companyId, company } = useCompany();
  const opportunities = useOpportunities(companyId).data;
  const { data: cockpit, isPending, isError, refetch } = useQuery({
    queryKey: ['cockpit', companyId], enabled: !!companyId,
    queryFn: () => fetchJson<CompanyCockpit>(`/api/companies/cockpit?companyId=${encodeURIComponent(companyId)}`),
  });
  const stages = cockpit?.stages;
  const inProgress = stages && Object.entries(stages).reduce((sum, [stage, count]) => stage === 'archived' || stage === 'approved' ? sum : sum + count, 0);
  return (
    <WorkspacePage>
      <PageHeader title={company?.legalName ?? 'Vue d’ensemble'} description="Ce qui demande une décision, puis les avis et les candidatures en cours." />
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-4">
        <Figure label="Avis ouverts" value={opportunities?.filter(item => item.priority !== 'REVIEW').length} />
        <Figure label="Avis de priorité élevée" value={opportunities?.filter(item => item.priority === 'HIGH').length} />
        <Figure label="Candidatures en préparation" value={inProgress} />
        <Figure label="Approuvées en interne" value={stages && (stages.approved ?? 0)} />
      </dl>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Panel title="À traiter">
            {isPending ? <LoadingState /> : isError ? <ErrorState message="Le suivi n’a pas pu être chargé." onRetry={() => void refetch()} /> : <ActionList cockpit={cockpit} />}
          </Panel>
          <OpportunityPanel />
          <DraftPanel />
        </div>
        <div className="min-w-0 space-y-6">
          {stages && Object.keys(stages).length > 0 && (
            <Panel title="Avancement des candidatures">
              <dl className="space-y-2 text-sm">
                {Object.entries(stageLabels).filter(([stage]) => stages[stage]).map(([stage, label]) => (
                  <div key={stage} className="flex justify-between gap-3"><dt>{label}</dt><dd className="font-medium tabular-nums">{stages[stage]}</dd></div>
                ))}
              </dl>
            </Panel>
          )}
          <CompanyDeadlinePanel />
          <CompanyUsagePanel />
        </div>
      </div>
    </WorkspacePage>
  );
}
