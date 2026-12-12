'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { fieldClass, FormError } from '@/components/form-parts';
import { Panel } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import type { PanelProps } from './types';
import { useAction } from './use-action';

export function PlanPanel({ companyId, detail, nameOf, reload }: PanelProps) {
  const { draft } = detail;
  const [title, setTitle] = useState(draft.title);
  const [responsibleId, setResponsibleId] = useState(draft.responsibleId ?? '');
  const [dueOn, setDueOn] = useState(draft.internalDueOn ?? '');
  const { busy, error, run } = useAction(reload);
  const editable = detail.me.canWrite && draft.stage === 'drafting';
  const candidates = [...new Set([...detail.workers, ...(draft.responsibleId ? [draft.responsibleId] : [])])];
  const changed = title.trim() !== draft.title || responsibleId !== (draft.responsibleId ?? '') || dueOn !== (draft.internalDueOn ?? '');

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(() => api('/api/bids/plan', { method: 'POST', body: {
      companyId, draftId: draft.id, expectedVersion: draft.version, title, responsibleId: responsibleId || null, internalDueOn: dueOn || null,
    } }));
  }

  return (
    <Panel title="Pilotage">
      <form onSubmit={submit}>
        <fieldset disabled={!editable || busy} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="plan-name">Titre de la candidature</Label>
            <Input id="plan-name" value={title} maxLength={500} required onChange={event => setTitle(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="plan-responsible">Responsable</Label>
            <select id="plan-responsible" className={fieldClass} value={responsibleId} onChange={event => setResponsibleId(event.target.value)}>
              <option value="">Non désigné</option>
              {candidates.map(id => <option key={id} value={id}>{nameOf(id)}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="plan-due">Échéance interne</Label>
            <Input id="plan-due" type="date" value={dueOn} onChange={event => setDueOn(event.target.value)} />
          </div>
          <FormError message={error} />
          {editable ? <Button type="submit" disabled={!changed || !title.trim()}>Enregistrer</Button>
            : <p className="text-sm text-muted-foreground">{detail.me.canWrite ? 'Modifiable uniquement en rédaction.' : 'Votre rôle permet la consultation seule.'}</p>}
        </fieldset>
      </form>
    </Panel>
  );
}
