'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, BookOpen, FileCheck2, FileWarning, Pencil, Plus, Search, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCompany } from '@/components/company-context';
import { NativeSelect } from '@/components/native-select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, ErrorState, LoadingState, PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { errorText, fetchJson, withQuery } from '@/lib/fetch-json';
import { knowledgeKindLabels, knowledgeKinds, type KnowledgeKind } from '@/lib/knowledge-kinds';

type Content = {
  id: string; title: string; text: string; kind: string; approved: boolean; evidenceDocumentId: string | null; evidenceLabel: string | null;
  author: string | null; authorId: string | null; approver: string | null; approvedAt: string | null; updatedAt: string;
};
type VaultItem = { id: string; label: string; expiresOn: string | null };
type Library = { contents: Content[]; documents: VaultItem[]; me: { userId: string; canWrite: boolean; canApprove: boolean } };
type Pending = { action: 'approve' | 'withdraw' | 'delete'; content: Content };

const day = (value: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(new Date(value));
const kindLabel = (kind: string) => knowledgeKindLabels[kind as KnowledgeKind] ?? kind;
const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

function ContentForm({ companyId, content, documents, onDone }: { companyId: string; content: Content | null; documents: VaultItem[]; onDone: () => void }) {
  const [title, setTitle] = useState(content?.title ?? '');
  const [text, setText] = useState(content?.text ?? '');
  const [kind, setKind] = useState(content?.kind ?? 'reference');
  const [evidence, setEvidence] = useState(content?.evidenceDocumentId ?? '');
  const save = useMutation({
    mutationFn: () => fetchJson('/api/knowledge/contents', { method: 'POST', body: { companyId, content: { title, text, kind, evidenceDocumentId: evidence || null }, ...(content ? { edit: { id: content.id, updatedAt: content.updatedAt } } : {}) } }),
    onSuccess: () => { toast.success(content ? 'Contenu modifié. Il doit être approuvé à nouveau.' : 'Contenu ajouté. Il reste à le faire approuver.'); onDone(); },
  });
  return (
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (!save.isPending) save.mutate(); }}>
      <DialogHeader>
        <DialogTitle>{content ? 'Modifier le contenu' : 'Ajouter un contenu'}</DialogTitle>
        <DialogDescription>Décrivez un fait vérifiable de l’entreprise. Une autre personne devra l’approuver avant tout usage dans un mémoire technique.</DialogDescription>
      </DialogHeader>
      <div className="space-y-1"><Label htmlFor="content-title">Titre</Label><Input id="content-title" required minLength={3} maxLength={300} value={title} onChange={event => setTitle(event.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="content-kind">Nature</Label><NativeSelect id="content-kind" value={kind} onChange={event => setKind(event.target.value)}>{knowledgeKinds.map(value => <option key={value} value={value}>{knowledgeKindLabels[value]}</option>)}</NativeSelect></div>
      <div className="space-y-1"><Label htmlFor="content-text">Texte</Label><Textarea id="content-text" required minLength={10} maxLength={8000} rows={9} className="max-h-[40vh]" value={text} onChange={event => setText(event.target.value)} placeholder="Client, lieu, période, montant, travaux réalisés…" /></div>
      <div className="space-y-1">
        <Label htmlFor="content-evidence">Justificatif du coffre-fort</Label>
        <NativeSelect id="content-evidence" value={evidence} onChange={event => setEvidence(event.target.value)}>
          <option value="">Aucun</option>
          {documents.map(document => <option key={document.id} value={document.id}>{document.label}{document.expiresOn ? ` (expire le ${day(document.expiresOn)})` : ''}</option>)}
        </NativeSelect>
        {documents.length === 0 && <p className="text-muted-foreground text-xs">Aucun document disponible dans le coffre-fort. Le justificatif pourra être ajouté plus tard.</p>}
      </div>
      {save.isError && <ErrorState message={errorText(save.error)} />}
      <DialogFooter><Button type="button" variant="outline" onClick={onDone}>Annuler</Button><Button type="submit" disabled={save.isPending}>{save.isPending ? 'Enregistrement…' : 'Enregistrer'}</Button></DialogFooter>
    </form>
  );
}

const confirmations = {
  approve: { title: 'Approuver ce contenu ?', button: 'Approuver', done: 'Contenu approuvé.' },
  withdraw: { title: 'Retirer l’approbation ?', button: 'Retirer l’approbation', done: 'Approbation retirée.' },
  delete: { title: 'Supprimer ce contenu ?', button: 'Supprimer', done: 'Contenu supprimé.' },
} as const;

function explain({ action, content }: Pending) {
  if (action === 'delete') return 'Le texte sera supprimé définitivement.';
  if (action === 'withdraw') return 'Il ne pourra plus être cité dans un nouveau mémoire technique.';
  return content.evidenceDocumentId
    ? `Vous confirmez avoir comparé ce texte avec son justificatif « ${content.evidenceLabel ?? 'document du coffre-fort'} ».`
    : 'Ce contenu n’a aucun justificatif. En l’approuvant, vous engagez l’entreprise sur son exactitude sans pièce à l’appui.';
}

function Library({ companyId }: { companyId: string }) {
  const client = useQueryClient();
  const key = ['knowledge', companyId];
  const library = useQuery({ queryKey: key, queryFn: ({ signal }) => fetchJson<Library>(withQuery('/api/knowledge/contents', { companyId }), { signal }) });
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [state, setState] = useState('');
  const [form, setForm] = useState<{ content: Content | null } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const act = useMutation({
    mutationFn: ({ action, content }: Pending) => action === 'delete'
      ? fetchJson('/api/knowledge/delete', { method: 'POST', body: { companyId, id: content.id, updatedAt: content.updatedAt } })
      : fetchJson('/api/knowledge/approve', { method: 'POST', body: { companyId, id: content.id, updatedAt: content.updatedAt, approved: action === 'approve', acceptWithoutEvidence: !content.evidenceDocumentId } }),
    onSuccess: (_result, { action }) => { toast.success(confirmations[action].done); client.invalidateQueries({ queryKey: key }); },
    onError: error => { toast.error(errorText(error)); client.invalidateQueries({ queryKey: key }); },
  });

  if (library.isPending) return <LoadingState />;
  if (library.isError) return <ErrorState message={errorText(library.error)} onRetry={() => void library.refetch()} />;
  const { contents, documents, me } = library.data;
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = contents.filter(content => (!kind || content.kind === kind) && (!state || (state === 'approved') === content.approved) && words.every(word => fold(`${content.title} ${content.text}`).includes(word)));
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]">
          <div className="space-y-1"><Label htmlFor="library-query">Rechercher</Label><div className="relative"><Search className="text-muted-foreground absolute top-2.5 left-3 size-4" aria-hidden="true" /><Input id="library-query" className="pl-9" maxLength={200} value={query} onChange={event => setQuery(event.target.value)} /></div></div>
          <div className="space-y-1"><Label htmlFor="library-kind">Nature</Label><NativeSelect id="library-kind" value={kind} onChange={event => setKind(event.target.value)}><option value="">Toutes</option>{knowledgeKinds.map(value => <option key={value} value={value}>{knowledgeKindLabels[value]}</option>)}</NativeSelect></div>
          <div className="space-y-1"><Label htmlFor="library-state">État</Label><NativeSelect id="library-state" value={state} onChange={event => setState(event.target.value)}><option value="">Tous</option><option value="waiting">À approuver</option><option value="approved">Approuvés</option></NativeSelect></div>
          {me.canWrite && <Button type="button" onClick={() => setForm({ content: null })}><Plus aria-hidden="true" />Ajouter</Button>}
        </CardContent>
      </Card>
      <p role="status" className="text-muted-foreground text-sm">{shown.length} contenu{shown.length > 1 ? 's' : ''}, dont {shown.filter(content => content.approved).length} approuvé{shown.filter(content => content.approved).length > 1 ? 's' : ''}</p>
      {contents.length === 0 ? <EmptyState icon={BookOpen} title="La bibliothèque est vide">Ajoutez vos marchés exécutés, vos méthodes, votre personnel et votre matériel : ils serviront à rédiger les mémoires techniques.</EmptyState> : shown.length === 0 && <EmptyState icon={Search} title="Aucun contenu ne correspond à ces critères" />}
      <ul className="space-y-3">
        {shown.map(content => {
          const mine = content.authorId === me.userId;
          return (
            <li key={content.id} className="bg-card space-y-3 rounded-xl border p-4 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={content.approved ? 'default' : 'secondary'}>{content.approved ? 'Approuvé' : 'À approuver'}</Badge><Badge variant="outline">{kindLabel(content.kind)}</Badge>
              </div>
              <h2 className="font-semibold break-words">{content.title}</h2>
              <p className="text-sm break-words whitespace-pre-wrap">{content.text}</p>
              <p className="flex items-center gap-1.5 text-sm">{content.evidenceDocumentId ? <><FileCheck2 className="size-4 text-emerald-600" aria-hidden="true" />Justificatif : {content.evidenceLabel ?? 'document du coffre-fort'}</> : <><FileWarning className="size-4 text-amber-600" aria-hidden="true" />Sans justificatif</>}</p>
              <p className="text-muted-foreground text-xs">{content.author ? `Rédigé par ${content.author}` : 'Auteur inconnu'}{content.approved && content.approver && content.approvedAt ? ` · approuvé par ${content.approver} le ${day(content.approvedAt)}` : ''}</p>
              <div className="flex flex-wrap items-center gap-2">
                {!content.approved && me.canApprove && !mine && content.authorId && <Button size="sm" disabled={act.isPending} onClick={() => setPending({ action: 'approve', content })}><BadgeCheck aria-hidden="true" />Approuver</Button>}
                {content.approved && me.canApprove && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => setPending({ action: 'withdraw', content })}><Undo2 aria-hidden="true" />Retirer l’approbation</Button>}
                {me.canWrite && <Button size="sm" variant="outline" onClick={() => setForm({ content })}><Pencil aria-hidden="true" />Modifier</Button>}
                {me.canWrite && !content.approved && <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => setPending({ action: 'delete', content })}><Trash2 aria-hidden="true" />Supprimer</Button>}
                {!content.approved && mine && <span className="text-muted-foreground text-xs">Une autre personne doit l’approuver.</span>}
                {!content.approved && !content.authorId && <span className="text-muted-foreground text-xs">Auteur inconnu : modifiez ce contenu pour en devenir l’auteur, puis faites-le approuver.</span>}
              </div>
            </li>
          );
        })}
      </ul>
      <Dialog open={form !== null} onOpenChange={open => { if (!open) setForm(null); }}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
          {form && <ContentForm companyId={companyId} content={form.content} documents={documents} onDone={() => { setForm(null); client.invalidateQueries({ queryKey: key }); }} />}
        </DialogContent>
      </Dialog>
      <AlertDialog open={pending !== null} onOpenChange={open => { if (!open) setPending(null); }}>
        {pending && <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{confirmations[pending.action].title}</AlertDialogTitle><AlertDialogDescription>{explain(pending)}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Annuler</AlertDialogCancel><AlertDialogAction onClick={() => act.mutate(pending)}>{confirmations[pending.action].button}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>}
      </AlertDialog>
    </div>
  );
}

export function KnowledgeLibrary() {
  const { companyId } = useCompany();
  return (
    <WorkspacePage>
      <PageHeader title="Bibliothèque" description="Références, méthodes et moyens de l’entreprise. Seuls les contenus approuvés par une personne autre que leur auteur peuvent être cités dans un mémoire technique." />
      <Library companyId={companyId} />
    </WorkspacePage>
  );
}
