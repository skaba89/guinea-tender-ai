'use client';
import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useCompany } from '@/components/company-context';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, ErrorState, PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import { ApiError, fetchJson } from '@/lib/fetch-json';

type Doc = { id: string; kind: string; issuedOn: string; expiresOn: string };
type Result = { requirements: { kind: string; status: string }[]; documents: { id: string; kind: string; status: string; remainingDays: number | null }[] };
const statusLabels: Record<string, string> = { document_present: 'Pièce présente', review_required: 'À vérifier', missing: 'Manquante', valid: 'Valide', expiring: 'À renouveler', expired: 'Expirée', expiry_unknown: 'Échéance inconnue', not_yet_valid: 'Pas encore valide' };
const blocking = new Set(['missing', 'expired', 'review_required', 'not_yet_valid']);

function StatusRow({ kind, status, remainingDays = null }: { kind: string; status: string; remainingDays?: number | null }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
      <span className="min-w-0 break-words">{kind}</span>
      <span className="flex items-center gap-2">{remainingDays !== null && <span className="text-muted-foreground tabular-nums">{remainingDays} j</span>}<Badge variant={blocking.has(status) ? 'destructive' : 'outline'}>{statusLabels[status] ?? status}</Badge></span>
    </li>
  );
}

export function AdministrativeInventory() {
  const { companyId } = useCompany();
  const [kinds, setKinds] = useState(''), [docs, setDocs] = useState<Doc[]>([]);
  const [result, setResult] = useState<Result | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const change = (id: string, patch: Partial<Doc>) => { setDocs(items => items.map(item => item.id === id ? { ...item, ...patch } : item)); setResult(null); };

  async function assess(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setResult(null);
    try {
      setResult(await fetchJson<Result>('/api/companies/administrative-inventory', { method: 'POST', body: {
        companyId, asOf: new Date().toISOString().slice(0, 10),
        requiredKinds: [...new Set(kinds.split('\n').map(line => line.trim()).filter(Boolean))],
        documents: docs.map(doc => ({ ...doc, expiresOn: doc.expiresOn || null })),
      } }));
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 403 ? 'Votre rôle ne permet pas ce contrôle.' : 'Contrôle impossible. Vérifiez que chaque pièce a un type et une date d’émission antérieure à son expiration.');
    } finally { setBusy(false); }
  }

  return (
    <WorkspacePage>
      <PageHeader title="Contrôle des pièces" description="Compare les pièces demandées par un avis aux dates que vous saisissez. Rien n’est enregistré et aucune authenticité n’est certifiée." />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Pièces">
          <form onSubmit={assess} className="space-y-6">
            <fieldset disabled={busy} className="space-y-6">
              <legend className="sr-only">Pièces à contrôler</legend>
              <div className="space-y-1.5"><Label htmlFor="required-kinds">Pièces demandées par l’avis</Label>
                <Textarea id="required-kinds" rows={5} maxLength={10000} required value={kinds} onChange={event => { setKinds(event.target.value); setResult(null); }} aria-describedby="required-kinds-help" />
                <p id="required-kinds-help" className="text-sm text-muted-foreground">Une par ligne. Reprenez le même nom pour la pièce correspondante.</p>
              </div>
              {docs.map((doc, index) => (
                <fieldset key={doc.id} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-end">
                  <legend className="px-1 text-sm font-medium">Pièce {index + 1}</legend>
                  <div className="space-y-1.5"><Label htmlFor={`kind-${doc.id}`}>Type</Label><Input id={`kind-${doc.id}`} required maxLength={100} value={doc.kind} onChange={event => change(doc.id, { kind: event.target.value })} /></div>
                  <div className="space-y-1.5"><Label htmlFor={`issued-${doc.id}`}>Émission</Label><Input id={`issued-${doc.id}`} type="date" required value={doc.issuedOn} onChange={event => change(doc.id, { issuedOn: event.target.value })} /></div>
                  <div className="space-y-1.5"><Label htmlFor={`expires-${doc.id}`}>Expiration</Label><Input id={`expires-${doc.id}`} type="date" value={doc.expiresOn} onChange={event => change(doc.id, { expiresOn: event.target.value })} /></div>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Retirer la pièce ${index + 1}`} onClick={() => { setDocs(items => items.filter(item => item.id !== doc.id)); setResult(null); }}><Trash2 aria-hidden="true" /></Button>
                </fieldset>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={docs.length >= 100} onClick={() => { setDocs(items => [...items, { id: crypto.randomUUID(), kind: '', issuedOn: '', expiresOn: '' }]); setResult(null); }}><Plus aria-hidden="true" />Ajouter une pièce</Button>
                <Button type="submit">{busy ? 'Contrôle…' : 'Contrôler'}</Button>
              </div>
            </fieldset>
          </form>
        </Panel>
        <div className="min-w-0 space-y-4" aria-live="polite">
          {error && <ErrorState message={error} />}
          {result ? <>
            <Panel title="Pièces demandées"><ul className="divide-y">{result.requirements.map(item => <StatusRow key={item.kind} {...item} />)}</ul></Panel>
            {!!result.documents.length && <Panel title="Pièces saisies"><ul className="divide-y">{result.documents.map(item => <StatusRow key={item.id} kind={item.kind} status={item.status} remainingDays={item.remainingDays} />)}</ul></Panel>}
          </> : !error && <EmptyState title="Le résultat s’affichera ici" />}
        </div>
      </div>
    </WorkspacePage>
  );
}
