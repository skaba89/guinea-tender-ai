'use client';

import { useState, type FormEvent } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { ErrorNote } from '@/components/company-page';
import type { Finance } from '@/components/financial-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiSend, errorMessage } from '@/lib/api-client';
import { parseRate, rateToText } from '@/lib/financial-calculation';

export function TaxRules({ companyId, finance, onChanged }: { companyId: string; finance: Finance; onChanged: () => Promise<void> }) {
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
    if (await run(() => apiSend('POST', '/api/finance/tax-rules', { companyId, label: String(form.get('label')).trim(), rateBasisPoints }))) element.reset();
  }

  return (
    <section aria-labelledby="taxes-title" className="space-y-4 rounded-xl border p-4 sm:p-5">
      <div>
        <h2 id="taxes-title" className="font-semibold">Taxes de l’entreprise</h2>
        <p className="text-sm text-muted-foreground">Aucun taux n’est fourni par défaut. Un propriétaire ou un approbateur valide chaque taux avant qu’il puisse être choisi dans une offre.</p>
      </div>
      {finance.taxRules.length === 0 ? <p className="text-sm text-muted-foreground">Aucune taxe enregistrée.</p> : (
        <ul className="divide-y rounded-md border">
          {finance.taxRules.map(rule => (
            <li key={rule.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <span>{rule.label} — {rateToText(rule.rateBasisPoints)} %</span>
              <span className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className={rule.validatedAt ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : ''}>{rule.validatedAt ? `Validée le ${new Date(rule.validatedAt).toLocaleDateString('fr-FR')}` : 'À valider'}</Badge>
                {finance.canApprove && !rule.validatedAt && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => apiSend('PATCH', '/api/finance/tax-rules', { companyId, taxRuleId: rule.id, action: 'validate' }))}><Check aria-hidden="true" />Valider ce taux</Button>}
                {finance.canApprove && <Button size="sm" variant="ghost" disabled={busy} aria-label={`Désactiver ${rule.label}`} onClick={() => run(() => apiSend('PATCH', '/api/finance/tax-rules', { companyId, taxRuleId: rule.id, action: 'deactivate' }))}><X aria-hidden="true" />Désactiver</Button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {finance.canWrite && (
        <form onSubmit={propose} className="grid items-end gap-3 sm:grid-cols-[1fr_8rem_auto]">
          <div className="space-y-2"><Label htmlFor="tax-label">Intitulé</Label><Input id="tax-label" name="label" required maxLength={100} disabled={busy} /></div>
          <div className="space-y-2"><Label htmlFor="tax-rate">Taux (%)</Label><Input id="tax-rate" name="rate" required inputMode="decimal" disabled={busy} /></div>
          <Button type="submit" variant="outline" disabled={busy}><Plus aria-hidden="true" />Ajouter</Button>
        </form>
      )}
      <ErrorNote message={error} />
    </section>
  );
}
