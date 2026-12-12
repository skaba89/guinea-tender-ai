'use client';

import { useState, type FormEvent } from 'react';
import { ListChecks } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorState, Panel } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import { vaultKinds, type VaultKind } from '@/lib/vault-kinds';

type Assessment = { requirements: { kind: VaultKind; status: 'document_present' | 'review_required' | 'missing' }[] };
const statusLabels = { document_present: 'Présente et en cours de validité', review_required: 'Présente, dates à vérifier ou dépassées', missing: 'Manquante' };

export function VaultRequirements({ companyId }: { companyId: string }) {
  const [result, setResult] = useState<Assessment | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requiredKinds = new FormData(event.currentTarget).getAll('kind');
    if (!requiredKinds.length) return setError('Choisissez au moins une pièce.');
    setBusy(true); setError('');
    try { setResult(await api('/api/companies/administrative-inventory', { method: 'POST', body: { companyId, requiredKinds } })); }
    catch (reason) { setResult(null); setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }

  return (
    <Panel title="Vérifier les pièces exigées par un dossier" description="Compare les pièces demandées avec le coffre. Ne vaut pas contrôle de conformité : une personne doit relire chaque pièce.">
      <form onSubmit={submit} className="space-y-4 pb-4" onChange={() => setResult(null)}>
        <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="sr-only">Pièces exigées</legend>
          {Object.entries(vaultKinds).map(([id, label]) => <label key={id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="kind" value={id} className="size-4 accent-primary" />{label}</label>)}
        </fieldset>
        <Button type="submit" variant="outline" disabled={busy}><ListChecks aria-hidden="true" />Vérifier</Button>
      </form>
      {error && <ErrorState message={error} />}
      {result && <ul role="status" className="divide-y rounded-md border text-sm">{result.requirements.map(item => <li key={item.kind} className="flex flex-wrap justify-between gap-2 p-3"><span>{vaultKinds[item.kind]}</span><span className={item.status === 'document_present' ? 'text-emerald-700' : item.status === 'missing' ? 'font-medium text-red-700' : 'text-amber-800'}>{statusLabels[item.status]}</span></li>)}</ul>}
    </Panel>
  );
}
