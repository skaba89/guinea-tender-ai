'use client';
import { useQuery } from '@tanstack/react-query';
import { useCompany } from '@/components/company-context';
import { ErrorState, LoadingState, Panel } from '@/components/workspace-ui';
import { fetchJson } from '@/lib/fetch-json';

type Usage = { month: string; active: boolean; plan: string | null; status: string; validUntil: string | null; features: { feature: string; used: number; limit: number; remaining: number }[] };
const planLabels: Record<string, string> = { starter: 'Starter', business: 'Business', enterprise: 'Enterprise' };
const featureLabels: Record<string, string> = { monthlyAiRuns: 'Analyses par IA', monthlyExports: 'Exports de documents' };

export function CompanyUsagePanel() {
  const { companyId } = useCompany();
  const { data: usage, isPending, isError, refetch } = useQuery({
    queryKey: ['usage', companyId], enabled: !!companyId,
    queryFn: () => fetchJson<Usage>(`/api/companies/usage?companyId=${encodeURIComponent(companyId)}`),
  });
  return (
    <Panel title="Abonnement">
      {isPending ? <LoadingState /> : isError ? <ErrorState message="L’abonnement n’a pas pu être chargé." onRetry={() => void refetch()} /> : !usage.plan ? (
        <p className="text-sm text-muted-foreground">Aucun abonnement actif. Les analyses par IA et les exports ne sont pas disponibles.</p>
      ) : (
        <div className="space-y-4 text-sm">
          <p><span className="font-medium">{planLabels[usage.plan] ?? usage.plan}</span> · {usage.active ? 'actif' : 'inactif'}{usage.validUntil && ` jusqu’au ${new Date(usage.validUntil).toLocaleDateString('fr-FR', { timeZone: 'UTC' })}`}</p>
          {usage.features.map(feature => (
            <div key={feature.feature} className="space-y-1">
              <div className="flex justify-between gap-3"><span>{featureLabels[feature.feature] ?? feature.feature}</span><span className="tabular-nums">{feature.used} / {feature.limit}</span></div>
              <progress className="block h-2 w-full appearance-none overflow-hidden rounded-full bg-secondary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary" aria-label={`${featureLabels[feature.feature] ?? feature.feature} utilisés ce mois-ci`} max={Math.max(1, feature.limit)} value={Math.min(feature.used, Math.max(1, feature.limit))} />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
