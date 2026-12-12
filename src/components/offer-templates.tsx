'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ListPlus, Save, Trash2 } from 'lucide-react';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState, Panel } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import type { TemplateLine } from '@/lib/financial-templates';

type Template = { id: string; name: string; kind: 'bpu' | 'dqe' };

/** Reusable lists of lines. Rendered inside the editor's fieldset, which disables it when the offer is read-only. */
export function OfferTemplates({ companyId, onInsert, readLines }: {
  companyId: string;
  onInsert: (lines: TemplateLine[]) => string | null;
  readLines: (withQuantities: boolean) => TemplateLine[] | string;
}) {
  const queryClient = useQueryClient(), queryKey = ['finance-templates', companyId];
  const base = `/api/finance/templates?companyId=${encodeURIComponent(companyId)}`;
  const query = useQuery({ queryKey, queryFn: ({ signal }) => api<{ templates: Template[] }>(base, { signal }) });
  const [chosen, setChosen] = useState('');
  const [name, setName] = useState('');
  const [quantities, setQuantities] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const templates = query.data?.templates ?? [], template = templates.find(item => item.id === chosen);

  async function run(work: () => Promise<string>) {
    setBusy(true); setError(''); setNotice(''); setConfirming(false);
    try { setNotice(await work()); } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  }
  const insert = () => run(async () => {
    const { lines } = await api<{ lines: TemplateLine[] }>(`${base}&templateId=${encodeURIComponent(chosen)}`);
    const refused = onInsert(lines);
    if (refused) throw Error(refused);
    return `${lines.length} ligne(s) ajoutée(s). Les prix restent à saisir.`;
  });
  const save = () => run(async () => {
    const lines = readLines(quantities);
    if (typeof lines === 'string') throw Error(lines);
    const { id } = await api<{ id: string }>('/api/finance/templates', { method: 'POST', body: { companyId, kind: quantities ? 'dqe' : 'bpu', name: name.trim(), lines } });
    await queryClient.invalidateQueries({ queryKey });
    setChosen(id); setName('');
    return 'Modèle enregistré.';
  });
  const remove = () => run(async () => {
    await api('/api/finance/templates', { method: 'DELETE', body: { companyId, templateId: chosen } });
    setChosen('');
    await queryClient.invalidateQueries({ queryKey });
    return 'Modèle supprimé.';
  });

  return (
    <Panel title="Modèles de lignes" description="Référence, désignation, unité et quantité. Aucun prix ni coût n’y est conservé.">
      <div className="space-y-4">
        {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="template-choice">Modèle</Label>
            <div className="flex flex-wrap gap-2">
              <NativeSelect id="template-choice" className="min-w-40 flex-1" disabled={busy || !templates.length} value={template ? chosen : ''} onChange={event => { setChosen(event.target.value); setConfirming(false); }}>
                <option value="">{query.isPending ? 'Chargement…' : templates.length ? 'Choisir un modèle' : 'Aucun modèle'}</option>
                {templates.map(item => <option key={item.id} value={item.id}>{item.name}{item.kind === 'bpu' ? ' (sans quantités)' : ''}</option>)}
              </NativeSelect>
              <Button type="button" variant="outline" disabled={busy || !template} onClick={insert}><ListPlus aria-hidden="true" />Insérer les lignes</Button>
              {confirming
                ? <Button type="button" variant="destructive" disabled={busy} onClick={remove}>Confirmer la suppression</Button>
                : <Button type="button" size="icon" variant="ghost" disabled={busy || !template} aria-label="Supprimer ce modèle" onClick={() => setConfirming(true)}><Trash2 aria-hidden="true" /></Button>}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="template-name">Enregistrer les lignes de cette offre comme modèle</Label>
            <div className="flex flex-wrap gap-2">
              <Input id="template-name" className="min-w-40 flex-1" maxLength={100} placeholder="Nom du modèle" disabled={busy} value={name} onChange={event => setName(event.target.value)} />
              <Button type="button" variant="outline" disabled={busy || !name.trim()} onClick={save}><Save aria-hidden="true" />Créer le modèle</Button>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" disabled={busy} checked={quantities} onChange={event => setQuantities(event.target.checked)} />Garder les quantités</label>
          </div>
        </div>
        {error && <ErrorState message={error} />}
        <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
      </div>
    </Panel>
  );
}
