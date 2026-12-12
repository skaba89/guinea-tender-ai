'use client';

import { useState } from 'react';
import { CheckCheck, RotateCcw, Send, Undo2 } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { FormError } from '@/components/form-parts';
import { Panel } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import { hasPoints, ReviewPoints } from './review-points';
import type { BidDetail, PanelProps } from './types';
import { useAction } from './use-action';

type Action = 'request_review' | 'approve' | 'return_to_draft' | 'reopen';

export function ReviewPanel({ companyId, detail, reload }: PanelProps) {
  const { draft, me } = detail;
  const [comment, setComment] = useState('');
  // Kept as it was when the question was asked: a refresh behind it must not change what is confirmed.
  const [asked, setAsked] = useState<{ action: Action; detail: BidDetail } | null>(null);
  const { busy, error, run } = useAction(reload);
  const openTasks = detail.tasks.filter(task => task.status === 'todo' || task.status === 'in_progress').length;

  function start(action: Action) {
    if ((action === 'request_review' || action === 'approve') && hasPoints(detail.points)) setAsked({ action, detail });
    else void decide(action, detail);
  }

  async function decide(action: Action, read: BidDetail) {
    const done = await run(() => api('/api/bids/review', { method: 'POST', body: {
      companyId, draftId: draft.id, action, expectedVersion: read.draft.version, expectedRevision: read.revision, ...(comment.trim() ? { comment } : {}),
    } }));
    if (done) setComment('');
  }

  const actions: { action: Action; label: string; icon: typeof Send; variant?: 'outline'; disabled?: boolean }[] = [];
  if (draft.stage === 'drafting' && me.canWrite) actions.push({ action: 'request_review', label: 'Demander la revue', icon: Send });
  if (draft.stage === 'in_review' && me.canApprove) actions.push({ action: 'approve', label: 'Approuver', icon: CheckCheck, disabled: openTasks > 0 });
  if (draft.stage === 'in_review' && me.canDecide) actions.push({ action: 'return_to_draft', label: 'Renvoyer en rédaction', icon: Undo2, variant: 'outline' });
  if (draft.stage === 'approved' && me.canWrite) actions.push({ action: 'reopen', label: 'Rouvrir la candidature', icon: RotateCcw, variant: 'outline' });

  const explanation = draft.stage === 'drafting'
    ? 'La candidature est modifiable. La revue doit être faite par une autre personne que son auteur.'
    : draft.stage === 'in_review'
      ? me.canApprove ? `La décision portera sur la version ${draft.version}, telle qu’affichée ici. Après l’approbation, toute correction demandera de rouvrir la candidature, puis de la faire approuver à nouveau.` : 'En attente d’une personne habilitée, autre que l’auteur et le demandeur de la revue.'
      : 'Approuvée en interne. Le dépôt auprès de l’acheteur reste à faire par vos soins, hors de cette application.';

  return (
    <Panel title="Revue interne">
      <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{explanation}</p>
      {draft.stage !== 'approved' && <ReviewPoints points={detail.points} />}
      {draft.stage === 'in_review' && openTasks > 0 && <p className="text-sm">{openTasks} tâche{openTasks > 1 ? 's' : ''} encore ouverte{openTasks > 1 ? 's' : ''} : l’approbation est bloquée.</p>}
      {actions.length > 0 && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="review-comment">Commentaire (facultatif)</Label>
            <Textarea id="review-comment" value={comment} maxLength={4000} onChange={event => setComment(event.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            {actions.map(({ action, label, icon: Icon, variant, disabled }) => (
              <Button key={action} variant={variant} disabled={busy || disabled} onClick={() => start(action)}><Icon aria-hidden="true" />{label}</Button>
            ))}
          </div>
        </div>
      )}
      <FormError message={error} />
      </div>
      <AlertDialog open={asked !== null} onOpenChange={open => { if (!open) setAsked(null); }}>
        {asked && (
          <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle>{asked.action === 'approve' ? 'Approuver malgré ces points ?' : 'Demander la revue malgré ces points ?'}</AlertDialogTitle>
              <AlertDialogDescription>
                {asked.action === 'approve' ? 'Votre approbation portera sur le dossier dans cet état, et ces points seront inscrits dans l’historique.' : 'Pendant la revue, les textes et les offres ne sont plus modifiables.'} Après l’approbation, toute correction demandera de rouvrir la candidature, puis de la faire approuver à nouveau.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ReviewPoints points={asked.detail.points} />
            <AlertDialogFooter>
              <AlertDialogCancel>Revenir au dossier</AlertDialogCancel>
              <AlertDialogAction onClick={() => void decide(asked.action, asked.detail)}>{asked.action === 'approve' ? 'Approuver quand même' : 'Demander quand même'}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </Panel>
  );
}
