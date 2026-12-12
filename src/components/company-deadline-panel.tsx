'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useCompany } from '@/components/company-context';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ErrorState, LoadingState, Panel } from '@/components/workspace-ui';
import { fetchJson } from '@/lib/fetch-json';

type Alert = { key: string; title: string; deadlineAt: string; remainingHours: number };
const remaining = (hours: number) => hours < 48 ? `${hours} h restantes` : `${Math.floor((hours - 1) / 24)} j restants`;

export function CompanyDeadlinePanel() {
  const { companyId } = useCompany();
  const [horizon, setHorizon] = useState('7');
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['deadlines', companyId, horizon], enabled: !!companyId,
    queryFn: () => fetchJson<{ alerts: Alert[] }>(`/api/companies/deadlines?companyId=${encodeURIComponent(companyId)}&horizonDays=${horizon}`).then(result => result.alerts),
  });
  return (
    <Panel title="Dates limites des avis" description="Avis de vos domaines et pays d’intervention.">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="deadline-horizon">Période</Label>
          <Select value={horizon} onValueChange={setHorizon}>
            <SelectTrigger id="deadline-horizon" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{['3', '7', '14', '30'].map(days => <SelectItem key={days} value={days}>{days} prochains jours</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {isPending ? <LoadingState /> : isError ? <ErrorState message="Les dates limites n’ont pas pu être chargées." onRetry={() => void refetch()} /> : !data.length ? (
          <p className="text-sm text-muted-foreground">Aucune date limite sur cette période.</p>
        ) : (
          <ul className="divide-y">
            {data.map(alert => (
              <li key={alert.key} className="space-y-0.5 py-2.5 first:pt-0 last:pb-0">
                <p className="text-sm font-medium break-words">{alert.title}</p>
                <p className="text-sm text-muted-foreground">{remaining(alert.remainingHours)} · {new Date(alert.deadlineAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Conakry' })} (Conakry)</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
