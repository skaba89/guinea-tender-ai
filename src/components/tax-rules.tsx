'use client';

import { useState, type FormEvent } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { useCompany } from '@/components/company-context';
import type { TaxRule } from '@/components/financial-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState, Panel } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import { parseRate, rateToText } from '@/lib/financial-calculation';

export function TaxRules({ companyId, taxRules, onChanged }: { companyId: string; taxRules: TaxRule[]; onChanged: () => Promise<void> }) {
  const { can } = useCompany();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await work(); await onChanged(); return true; } catch (reason) { setError(errorMessage(reason)); return false; } finally { setBusy(false); }
  }
  async function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget, form = new FormData(element), rateBasisPoints = parseRate(String(form.get('rate')));
    if (rateBasisPoints === null) return setError('Taux invalide : un nombre de 0 à 100, deux décimales au plus.');
    if (await run(() => api('/api/finance/tax-rules', { method: 'POST', body: { companyId, label: String(form.get('label')).trim(), rateBasisPoints } }))) element.reset();
  }

  return (
    <Panel title="Taxes de l’entreprise" description="Aucun taux n’est fourni par défaut. Un propriétaire ou un approbateur valide chaque taux avant qu’il puisse être choisi dans une offre.">
      <div className="space-y-4">
      {taxRules.length === 0 ? <p className="text-sm text-muted-foreground">Aucune taxe enregistrée.</p> : (
        <ul className="divide-y rounded-md border">
          {taxRules.map(rule => (
            <li key={rule.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <span>{rule.label} — {rateToText(rule.rateBasisPoints)} %</span>
              <span className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className={rule.validatedAt ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : ''}>{rule.validatedAt ? `Validée le ${new Date(rule.validatedAt).toLocaleDateString('fr-FR')}` : 'À valider'}</Badge>
                {can('bid:approve') && !rule.validatedAt && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api('/api/finance/tax-rules', { method: 'PATCH', body: { companyId, taxRuleId: rule.id, action: 'validate' } }))}><Check aria-hidden="true" />Valider ce taux</Button>}
                {can('bid:approve') && <Button size="sm" variant="ghost" disabled={busy} aria-label={`Désactiver ${rule.label}`} onClick={() => run(() => api('/api/finance/tax-rules', { method: 'PATCH', body: { companyId, taxRuleId: rule.id, action: 'deactivate' } }))}><X aria-hidden="true" />Désactiver</Button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {can('finance:write') && (
        <form onSubmit={propose} className="grid items-end gap-3 sm:grid-cols-[1fr_8rem_auto]">
          <div className="space-y-2"><Label htmlFor="tax-label">Intitulé</Label><Input id="tax-label" name="label" required maxLength={100} disabled={busy} /></div>
          <div className="space-y-2"><Label htmlFor="tax-rate">Taux (%)</Label><Input id="tax-rate" name="rate" required inputMode="decimal" disabled={busy} /></div>
          <Button type="submit" variant="outline" disabled={busy}><Plus aria-hidden="true" />Ajouter</Button>
        </form>
      )}
      {error && <ErrorState message={error} />}
      </div>
    </Panel>
  );
}
