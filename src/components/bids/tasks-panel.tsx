'use client';

import { useState, type FormEvent } from 'react';
import { CornerDownRight, ListTodo, Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { fieldClass, FormError } from '@/components/form-parts';
import { EmptyState, Panel } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import { formatDay, taskLabels } from '@/lib/labels';
import type { PanelProps, Task } from './types';
import { useAction } from './use-action';

/** Which form is open: a new task (optionally under a parent) or the edition of one. */
type Editing = { parentId: string | null } | { task: Task } | null;

export function TasksPanel(props: PanelProps) {
  const { detail } = props;
  const [editing, setEditing] = useState<Editing>(null);
  const roots = detail.tasks.filter(task => !task.parentId);
  const done = detail.tasks.filter(task => task.status === 'done').length;
  const active = detail.tasks.filter(task => task.status !== 'cancelled').length;

  return (
    <Panel title="Tâches" description={active > 0 ? `${done} terminée${done > 1 ? 's' : ''} sur ${active}` : undefined}
      actions={detail.me.canWrite && <Button size="sm" variant="outline" onClick={() => setEditing({ parentId: null })}><Plus aria-hidden="true" />Ajouter une tâche</Button>}>
      {editing && 'parentId' in editing && editing.parentId === null && <TaskForm {...props} editing={editing} close={() => setEditing(null)} />}
      {roots.length === 0 && !editing && <EmptyState icon={ListTodo} title="Aucune tâche">Répartissez la préparation : pièces à réunir, sections à rédiger, offre financière à relire.</EmptyState>}
      <ul className="divide-y">
        {roots.map(task => (
          <li key={task.id} className="space-y-3 py-3">
            <TaskRow {...props} task={task} editing={editing} setEditing={setEditing} />
            <ul className="space-y-3">
              {detail.tasks.filter(child => child.parentId === task.id).map(child => (
                <li key={child.id} className="flex gap-2 pl-2 sm:pl-5">
                  <CornerDownRight className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0 flex-1"><TaskRow {...props} task={child} editing={editing} setEditing={setEditing} /></div>
                </li>
              ))}
            </ul>
            {editing && 'parentId' in editing && editing.parentId === task.id && <TaskForm {...props} editing={editing} close={() => setEditing(null)} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function TaskRow({ task, editing, setEditing, ...props }: PanelProps & { task: Task; editing: Editing; setEditing: (value: Editing) => void }) {
  const { companyId, detail, nameOf, reload } = props;
  const { busy, error, run } = useAction(reload);
  if (editing && 'task' in editing && editing.task.id === task.id) return <TaskForm {...props} editing={editing} close={() => setEditing(null)} />;

  const open = task.status === 'todo' || task.status === 'in_progress';
  const overdue = open && task.dueOn !== null && task.dueOn < new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className={`break-words text-sm font-medium ${open ? '' : 'text-muted-foreground line-through'}`}>{task.title}</p>
          {task.description && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{task.description}</p>}
          <p className="text-xs text-muted-foreground">
            {task.assigneeId ? nameOf(task.assigneeId) : 'Non attribuée'}
            {task.dueOn && <> · <span className={overdue ? 'font-medium text-destructive' : ''}>{overdue ? 'En retard, prévue le ' : 'Pour le '}{formatDay(task.dueOn)}</span></>}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <select aria-label={`État de la tâche ${task.title}`} className={`${fieldClass} w-32`} value={task.status} disabled={busy || !detail.me.canWrite}
            onChange={event => { const status = event.target.value; void run(() => api('/api/bids/tasks', { method: 'PATCH', body: { companyId, taskId: task.id, expectedVersion: task.version, status } })); }}>
            {Object.entries(taskLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {detail.me.canWrite && <Button size="icon" variant="ghost" aria-label={`Modifier la tâche ${task.title}`} title="Modifier" onClick={() => setEditing({ task })}><Pencil aria-hidden="true" /></Button>}
          {detail.me.canWrite && !task.parentId && open && <Button size="icon" variant="ghost" aria-label={`Ajouter une sous-tâche à ${task.title}`} title="Ajouter une sous-tâche" onClick={() => setEditing({ parentId: task.id })}><Plus aria-hidden="true" /></Button>}
        </div>
      </div>
      <FormError message={error} />
    </div>
  );
}

function TaskForm({ companyId, detail, nameOf, reload, editing, close }: PanelProps & { editing: NonNullable<Editing>; close: () => void }) {
  const task = 'task' in editing ? editing.task : null;
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId ?? '');
  const [dueOn, setDueOn] = useState(task?.dueOn ?? '');
  // Chosen once per form: sending the same form twice cannot create two tasks.
  const [newId] = useState(() => crypto.randomUUID());
  const { busy, error, run } = useAction(reload);
  const prefix = task?.id ?? newId;
  const candidates = [...new Set([...detail.workers, ...(task?.assigneeId ? [task.assigneeId] : [])])];

  async function submit(event: FormEvent) {
    event.preventDefault();
    const fields = { title, description, assigneeId: assigneeId || null, dueOn: dueOn || null };
    const saved = await run(() => task
      ? api('/api/bids/tasks', { method: 'PATCH', body: { companyId, taskId: task.id, expectedVersion: task.version, ...fields } })
      : api('/api/bids/tasks', { method: 'POST', body: { id: newId, companyId, draftId: detail.draft.id, parentId: 'parentId' in editing ? editing.parentId : null, ...fields } }));
    if (saved) close();
  }

  return (
    <form onSubmit={submit} className="rounded-md border bg-muted/40 p-4">
      <fieldset disabled={busy} className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor={`title-${prefix}`}>{task ? 'Tâche' : 'parentId' in editing && editing.parentId ? 'Nouvelle sous-tâche' : 'Nouvelle tâche'}</Label>
          <Input id={`title-${prefix}`} autoFocus required maxLength={300} value={title} onChange={event => setTitle(event.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`description-${prefix}`}>Précisions</Label>
          <Textarea id={`description-${prefix}`} maxLength={4000} value={description} onChange={event => setDescription(event.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`assignee-${prefix}`}>Attribuée à</Label>
            <select id={`assignee-${prefix}`} className={fieldClass} value={assigneeId} onChange={event => setAssigneeId(event.target.value)}>
              <option value="">Personne</option>
              {candidates.map(id => <option key={id} value={id}>{nameOf(id)}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`due-${prefix}`}>Échéance</Label>
            <Input id={`due-${prefix}`} type="date" value={dueOn} onChange={event => setDueOn(event.target.value)} />
          </div>
        </div>
        <FormError message={error} />
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={!title.trim()}>Enregistrer</Button>
          <Button type="button" size="sm" variant="ghost" onClick={close}>Fermer</Button>
        </div>
      </fieldset>
    </form>
  );
}
