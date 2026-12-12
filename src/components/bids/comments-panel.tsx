'use client';

import { useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { fieldClass, FormError } from '@/components/form-parts';
import { Panel } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import { formatInstant } from '@/lib/labels';
import type { PanelProps } from './types';
import { useAction } from './use-action';

export function CommentsPanel({ companyId, detail, nameOf, reload }: PanelProps) {
  const [body, setBody] = useState('');
  const [taskId, setTaskId] = useState('');
  const [nextId, setNextId] = useState(() => crypto.randomUUID());
  const { busy, error, run } = useAction(reload);
  const taskTitles = new Map(detail.tasks.map(task => [task.id, task.title]));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const saved = await run(() => api('/api/bids/comments', { method: 'POST', body: { id: nextId, companyId, draftId: detail.draft.id, taskId: taskId || null, body } }));
    if (!saved) return;
    setBody('');
    setNextId(crypto.randomUUID());
  }

  return (
    <Panel title="Commentaires">
      <div className="space-y-4">
      {detail.comments.length === 0 && <p className="text-sm text-muted-foreground">Aucun commentaire pour l’instant.</p>}
      <ul className="space-y-4">
        {detail.comments.map(comment => (
          <li key={comment.id} className="flex items-start justify-between gap-3 text-sm">
            <div className="min-w-0 space-y-0.5">
              <p><strong>{nameOf(comment.authorId)}</strong> <span className="text-xs text-muted-foreground">{formatInstant(comment.createdAt)}{comment.taskId && ` · ${taskTitles.get(comment.taskId) ?? 'tâche'}`}</span></p>
              <p className={`whitespace-pre-wrap break-words ${comment.deletedAt ? 'italic text-muted-foreground' : ''}`}>{comment.deletedAt ? 'Commentaire retiré' : comment.body}</p>
            </div>
            {!comment.deletedAt && detail.me.canWrite && (comment.authorId === detail.me.userId || detail.me.canModerate) && (
              <Button size="icon" variant="ghost" disabled={busy} aria-label="Retirer ce commentaire" title="Retirer" onClick={() => run(() => api('/api/bids/comments', { method: 'DELETE', body: { companyId, commentId: comment.id } }))}><Trash2 aria-hidden="true" /></Button>
            )}
          </li>
        ))}
      </ul>
      {detail.me.canWrite && (
        <form onSubmit={submit} className="space-y-3 border-t pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="comment-body">Ajouter un commentaire</Label>
            <Textarea id="comment-body" required maxLength={4000} value={body} onChange={event => setBody(event.target.value)} />
          </div>
          <div className="flex flex-wrap items-end justify-between gap-3">
            {detail.tasks.length > 0 && (
              <div className="w-full space-y-1.5 sm:w-64">
                <Label htmlFor="comment-task">À propos de</Label>
                <select id="comment-task" className={fieldClass} value={taskId} onChange={event => setTaskId(event.target.value)}>
                  <option value="">L’ensemble de la candidature</option>
                  {detail.tasks.map(task => <option key={task.id} value={task.id}>{task.title}</option>)}
                </select>
              </div>
            )}
            <Button type="submit" disabled={busy || !body.trim()}>Publier</Button>
          </div>
        </form>
      )}
      <FormError message={error} />
      </div>
    </Panel>
  );
}
