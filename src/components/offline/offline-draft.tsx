'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { fieldClass, FormError } from '@/components/form-parts';
import { errorMessage } from '@/lib/api-client';
import { formatDay, formatInstant, taskLabels } from '@/lib/labels';
import type { Edit, QueueEntry } from '@/lib/offline-queue';
import { enqueue, type Snapshot } from '@/lib/offline-store';

type Props = { snapshot: Snapshot; queue: QueueEntry[] };
type NewEdit = Pick<Edit, 'kind' | 'target' | 'fields' | 'base' | 'baseVersion'>;

const find = (queue: QueueEntry[], kinds: QueueEntry['kind'][], target: string) => queue.find(entry => kinds.includes(entry.kind) && entry.target === target);

export function OfflineDraft({ snapshot, queue }: Props) {
  const [error, setError] = useState<string | null>(null);
  const editable = snapshot.draft.canWrite && snapshot.draft.stage === 'drafting';

  async function save(edit: NewEdit) {
    try {
      await enqueue({ userId: snapshot.userId, companyId: snapshot.companyId, draftId: snapshot.draftId, ...edit });
      setError(null);
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <section className="space-y-4 rounded-lg border bg-card p-5">
        <p className="text-sm text-muted-foreground">Copie du {formatInstant(snapshot.savedAt)}</p>
        <FormError message={error} />
        <TextField id="offline-title" label="Titre de la candidature" value={find(queue, ['title'], 'title')?.fields.title ?? snapshot.draft.title} entry={find(queue, ['title'], 'title')}
          disabled={!editable} maxLength={500} required
          save={title => save({ kind: 'title', target: 'title', fields: { title }, base: { title: snapshot.draft.title }, baseVersion: snapshot.draft.version })} />
        {!editable && <p className="text-sm">Textes en lecture seule : la candidature n’est plus en rédaction, ou votre rôle ne permet pas de la modifier.</p>}
      </section>
      <section className="space-y-5 rounded-lg border bg-card p-5" aria-labelledby="offline-sections">
        <h2 id="offline-sections" className="font-semibold">Mémoire technique</h2>
        {snapshot.sections.map(section => {
          const entry = find(queue, ['section'], section.sectionKey);
          return (
            <TextField key={section.sectionKey} id={`section-${section.sectionKey}`} label={section.title || section.sectionKey} multiline value={entry?.fields.body ?? section.body} entry={entry} disabled={!editable} maxLength={20000}
              save={body => save({ kind: 'section', target: section.sectionKey, fields: { body }, base: { body: section.body }, baseVersion: section.version })} />
          );
        })}
      </section>
      <Tasks snapshot={snapshot} queue={queue} save={save} />
      <Comments snapshot={snapshot} queue={queue} save={save} />
    </div>
  );
}

function WaitingBadge({ entry }: { entry?: QueueEntry }) {
  if (!entry) return null;
  return <Badge variant={entry.state === 'pending' ? 'secondary' : 'destructive'}>{entry.state === 'pending' ? 'En attente d’envoi' : 'À résoudre'}</Badge>;
}

/** Writes to the device shortly after each keystroke, so a closed tab loses nothing that was visible for a moment. */
function TextField({ id, label, value, entry, disabled, multiline, maxLength, required, save }: {
  id: string; label: string; value: string; entry?: QueueEntry; disabled: boolean; multiline?: boolean; maxLength: number; required?: boolean; save: (value: string) => Promise<boolean>;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; });

  async function flush() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const text = latest.current;
    if (text === null || (required && !text.trim())) return;
    if (await saveRef.current(text) && latest.current === text) { latest.current = null; setTyped(null); }
  }
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; });
  useEffect(() => {
    const leave = () => void flushRef.current();
    document.addEventListener('visibilitychange', leave);
    return () => { document.removeEventListener('visibilitychange', leave); leave(); };
  }, []);

  function change(text: string) {
    latest.current = text;
    setTyped(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 250);
  }
  const props = { id, value: typed ?? value, maxLength, disabled: disabled || (entry !== undefined && entry.state === 'conflict'), onChange: (event: { target: { value: string } }) => change(event.target.value), onBlur: () => void flush() };
  return (
    <div className="space-y-1.5">
      <div className="flex min-h-6 items-center justify-between gap-2"><Label htmlFor={id}>{label}</Label><WaitingBadge entry={entry} /></div>
      {multiline ? <Textarea {...props} className="min-h-32" /> : <Input {...props} />}
    </div>
  );
}

type PanelProps = Props & { save: (edit: NewEdit) => Promise<boolean> };

function Tasks({ snapshot, queue, save }: PanelProps) {
  const [title, setTitle] = useState('');
  const [dueOn, setDueOn] = useState('');
  const created = queue.filter(entry => entry.kind === 'new_task' && !snapshot.tasks.some(task => task.id === entry.target));

  async function add(event: FormEvent) {
    event.preventDefault();
    const saved = await save({ kind: 'new_task', target: crypto.randomUUID(), fields: { title, dueOn: dueOn || null }, base: {}, baseVersion: 0 });
    if (saved) { setTitle(''); setDueOn(''); }
  }
  return (
    <section className="space-y-4 rounded-lg border bg-card p-5" aria-labelledby="offline-tasks">
      <h2 id="offline-tasks" className="font-semibold">Tâches</h2>
      {!snapshot.tasks.length && !created.length && <p className="text-sm text-muted-foreground">Aucune tâche.</p>}
      <ul className="divide-y">
        {snapshot.tasks.map(task => {
          const entry = find(queue, ['task'], task.id);
          const status = entry?.fields.status ?? task.status;
          return (
            <li key={task.id} className={`flex flex-wrap items-center justify-between gap-2 py-2 text-sm ${task.parentId ? 'pl-5' : ''}`}>
              <div className="min-w-0 flex-1"><p className="break-words">{entry?.fields.title ?? task.title}</p>{task.dueOn && <p className="text-muted-foreground">Pour le {formatDay(task.dueOn)}</p>}</div>
              <WaitingBadge entry={entry} />
              <div className="w-32"><select aria-label={`État de la tâche ${task.title}`} className={fieldClass} value={status} disabled={!snapshot.draft.canWrite || entry?.state === 'conflict'}
                onChange={event => void save({ kind: 'task', target: task.id, fields: { status: event.target.value }, base: { status: task.status }, baseVersion: task.version })}>
                {Object.entries(taskLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></div>
            </li>
          );
        })}
        {created.map(entry => <li key={entry.key} className="flex items-center justify-between gap-2 py-2 text-sm"><span className="min-w-0 break-words">{entry.fields.title}</span><WaitingBadge entry={entry} /></li>)}
      </ul>
      {snapshot.draft.canWrite && (
        <form onSubmit={add} className="flex flex-wrap items-end gap-3 border-t pt-4">
          <div className="min-w-0 flex-1 basis-52 space-y-1.5"><Label htmlFor="offline-task">Nouvelle tâche</Label><Input id="offline-task" required maxLength={300} value={title} onChange={event => setTitle(event.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="offline-task-due">Échéance</Label><Input id="offline-task-due" type="date" value={dueOn} onChange={event => setDueOn(event.target.value)} /></div>
          <Button type="submit" disabled={!title.trim()}>Ajouter</Button>
        </form>
      )}
    </section>
  );
}

function Comments({ snapshot, queue, save }: PanelProps) {
  const [body, setBody] = useState('');
  const created = queue.filter(entry => entry.kind === 'new_comment' && !snapshot.comments.some(comment => comment.id === entry.target));

  async function add(event: FormEvent) {
    event.preventDefault();
    if (await save({ kind: 'new_comment', target: crypto.randomUUID(), fields: { body }, base: {}, baseVersion: 0 })) setBody('');
  }
  return (
    <section className="space-y-4 rounded-lg border bg-card p-5" aria-labelledby="offline-comments">
      <h2 id="offline-comments" className="font-semibold">Commentaires</h2>
      <ul className="space-y-3 text-sm">
        {snapshot.comments.map(comment => <li key={comment.id}><p><strong>{comment.author}</strong> <span className="text-xs text-muted-foreground">{formatInstant(comment.createdAt)}</span></p><p className="whitespace-pre-wrap break-words">{comment.body}</p></li>)}
        {created.map(entry => <li key={entry.key} className="flex items-start justify-between gap-2"><p className="min-w-0 whitespace-pre-wrap break-words">{entry.fields.body}</p><WaitingBadge entry={entry} /></li>)}
      </ul>
      {snapshot.draft.canWrite && (
        <form onSubmit={add} className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="offline-comment">Ajouter un commentaire</Label><Textarea id="offline-comment" required maxLength={4000} value={body} onChange={event => setBody(event.target.value)} /></div>
          <Button type="submit" disabled={!body.trim()}>Ajouter</Button>
        </form>
      )}
    </section>
  );
}
