'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ClipboardPaste, FileSearch, FileUp, Link2, ListChecks, Pause, Pencil, PenLine, Play, Plus, Trash2, TriangleAlert, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useCompany } from '@/components/company-context';
import { NativeSelect } from '@/components/native-select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, ErrorState, LoadingState, PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import type { DaoRequirement, readPage, viewAnalysis } from '@/lib/dao-analysis';
import { api, ApiError, errorMessage, withQuery } from '@/lib/api-client';
import { rememberDraft, withDraft } from '@/lib/draft-address';
import { uploadForm } from '@/lib/file-transfer';
import { cn } from '@/lib/utils';
import { workspaceHref, workspacePageExists } from '@/lib/workspace-navigation';

type Analysis = ReturnType<typeof viewAnalysis>;
type Listed = { id: string; bidDraftId: string | null; fileName: string; status: string; createdAt: string; pages: number; summary: Analysis['summary'] };
type Listing = { analyses: Listed[]; services: { reading: boolean; assistant: boolean } };
type Evidence = { knowledge: { id: string; title: string }[]; vault: { id: string; label: string; expiresOn: string | null }[] };
type Detail = { analysis: Analysis; evidence: Evidence };
type PageContent = Awaited<ReturnType<typeof readPage>>;
type Passage = PageContent['remaining'][number] & { page: number; index: number };
type Draft = { id: string; title: string; stage: string };
type Change = { id: string; review?: string; title?: string; section?: string; mandatory?: string; compliance?: string; evidence?: { kind: string; id: string } | null; note?: string };

const sectionLabels: Record<string, string> = { administrative: 'Administratif', technical: 'Technique', financial: 'Financier' };
const mandatoryLabels: Record<string, string> = { yes: 'Obligatoire', no: 'Facultatif', unknown: 'Caractère à préciser' };
const statusLabels: Record<string, string> = { manual: 'Saisie manuelle', pending: 'À analyser', analyzing: 'Analyse en cours', review: 'À valider' };
const originLabels: Record<string, string> = { model: 'Repérée par l’assistant', rule: 'Repérée par mots-clés', both: 'Repérée par l’assistant et par mots-clés', manual: 'Ajoutée à la main' };
const reasonLabels: Record<string, string> = { gateway_warning: 'lecture incertaine', text_missing: 'aucun texte lu', ocr_confidence_missing: 'qualité de lecture inconnue', ocr_confidence_low: 'lecture de mauvaise qualité' };
const failureLabels: Record<string, string> = {
  not_configured: 'L’assistant n’est pas configuré.', unavailable: 'L’assistant ne répond pas.', busy: 'L’assistant est occupé.',
  timeout: 'L’assistant a mis trop de temps à répondre.', invalid_answer: 'L’assistant a renvoyé une réponse inutilisable.', quota: 'Le quota d’analyses par IA est atteint ou l’abonnement est inactif.',
};
const day = (value: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(new Date(value));
const seconds = (ms: number) => `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`;

// A choice like any other: leaving the list untouched must not silently mean "no bid".
const NO_BID = 'none';

function UploadPanel({ companyId, services, drafts, initialDraftId, onStored }: { companyId: string; services: Listing['services']; drafts: Draft[]; initialDraftId: string; onStored: (analysis: Analysis) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const open = drafts.filter(draft => draft.stage === 'drafting');
  const [draftId, setDraftId] = useState(() => open.some(draft => draft.id === initialDraftId) ? initialDraftId : '');
  const input = useRef<HTMLInputElement>(null);
  const send = useMutation({
    mutationFn: (manual: boolean) => {
      const form = new FormData();
      form.set('companyId', companyId);
      if (draftId !== NO_BID) form.set('bidDraftId', draftId);
      if (manual) form.set('manual', 'true');
      form.set('file', file as File);
      return uploadForm('/api/dao/analyses', form).then(response => response.json() as Promise<Analysis>);
    },
    onSuccess: analysis => { setFile(null); if (input.current) input.current.value = ''; onStored(analysis); },
  });
  const tooLarge = file !== null && file.size > 5 * 1024 * 1024;
  return (
    <Panel title="Déposer un dossier d’appel d’offres" description="PDF de 5 Mo et 50 pages au plus. Un dossier plus long s’envoie en plusieurs parties.">
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (file && draftId && !tooLarge && !send.isPending) send.mutate(!services.reading); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="dao-file">Fichier PDF</Label><Input id="dao-file" ref={input} type="file" accept="application/pdf,.pdf" required onChange={event => { setFile(event.target.files?.[0] ?? null); send.reset(); }} /></div>
          <div className="space-y-1.5"><Label htmlFor="dao-draft">Candidature concernée</Label><NativeSelect id="dao-draft" required aria-describedby="dao-draft-help" value={draftId} onChange={event => setDraftId(event.target.value)}><option value="" disabled>Choisir…</option>{open.map(draft => <option key={draft.id} value={draft.id}>{draft.title}</option>)}<option value={NO_BID}>Sans candidature pour le moment</option></NativeSelect>
            <p id="dao-draft-help" className="text-muted-foreground text-xs">{draftId === NO_BID ? 'Ses exigences n’apparaîtront ni dans un mémoire ni dans un dossier tant que l’analyse n’est pas rattachée. Vous pourrez la rattacher ensuite.' : 'Ses exigences serviront au mémoire et au dossier de cette candidature. Seules les candidatures en rédaction sont proposées.'}</p></div>
        </div>
        {tooLarge && <p role="alert" className="text-destructive text-sm">Ce fichier dépasse 5 Mo.</p>}
        {!services.reading && <p className="text-muted-foreground text-sm">La lecture automatique n’est pas activée sur cette installation. Vous pouvez enregistrer le dossier, puis coller le texte de ses pages ou saisir ses exigences vous-même.</p>}
        {send.isPending && <LoadingState label="Lecture du document… Un document numérisé peut demander plusieurs minutes." />}
        {send.isError && <ErrorState message={errorMessage(send.error)} />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!file || !draftId || tooLarge || send.isPending}><FileUp aria-hidden="true" />{services.reading ? 'Envoyer et lire' : 'Enregistrer pour une saisie manuelle'}</Button>
          {services.reading && send.isError && file && draftId && <Button type="button" variant="outline" onClick={() => send.mutate(true)}>Continuer sans lecture automatique</Button>}
        </div>
      </form>
    </Panel>
  );
}

/** Runs the batches one after the other. Leaving the page only pauses the analysis. */
function ProgressPanel({ companyId, analysis, assistant, canWrite, onUpdate }: { companyId: string; analysis: Analysis; assistant: boolean; canWrite: boolean; onUpdate: (analysis: Analysis) => void }) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const wanted = useRef(false);
  useEffect(() => () => { wanted.current = false; }, []);

  async function run(useModel: boolean) {
    wanted.current = true; setRunning(true); setError('');
    try {
      while (wanted.current) {
        const next = await api<Analysis>('/api/dao/analyses/step', { method: 'POST', body: { companyId, id: analysis.id, useModel } });
        onUpdate(next);
        if (next.errorCode) { setError(failureLabels[next.errorCode] ?? 'L’analyse s’est arrêtée.'); break; }
        if (next.status === 'review') break;
      }
    } catch (failure) { setError(errorMessage(failure)); }
    wanted.current = false; setRunning(false);
  }

  const done = analysis.metrics.nextBatch, total = analysis.batches;
  if (analysis.status === 'manual') return <p className="text-muted-foreground text-sm">Ce dossier n’a pas été lu automatiquement : collez le texte de ses pages pour y rechercher les exigences par mots-clés, ou ajoutez-les vous-même avec leur page. La liste peut être incomplète : comparez-la avec le dossier.</p>;
  if (analysis.status === 'review' && !error) {
    return <p className="text-muted-foreground text-sm">Recherche terminée : {analysis.summary.total} exigence{analysis.summary.total > 1 ? 's' : ''} relevée{analysis.summary.total > 1 ? 's' : ''}. Cette liste peut être incomplète : comparez-la avec le dossier.{analysis.metrics.modelCalls > 0 && ` Assistant ${analysis.model} : ${analysis.metrics.modelCalls} appel${analysis.metrics.modelCalls > 1 ? 's' : ''}, ${seconds(analysis.metrics.modelMs / analysis.metrics.modelCalls)} en moyenne.`}{analysis.metrics.invalidAnswers > 0 && ` ${analysis.metrics.invalidAnswers} réponse${analysis.metrics.invalidAnswers > 1 ? 's' : ''} inexploitable${analysis.metrics.invalidAnswers > 1 ? 's' : ''} : ces passages n’ont été examinés que par mots-clés.`}</p>;
  }
  return (
    <div className="space-y-3">
      <div className="space-y-1"><p role="status" className="text-sm">{running ? 'Recherche des exigences…' : done > 0 ? 'Recherche interrompue' : 'Recherche des exigences à lancer'} — {done} partie{done > 1 ? 's' : ''} sur {total}</p><Progress value={total ? done / total * 100 : 0} aria-label="Avancement de l’analyse" /></div>
      {error && <ErrorState message={`${error} Ce qui est déjà analysé est conservé.`} />}
      {canWrite && <div className="flex flex-wrap gap-2">
        {running ? <Button type="button" variant="outline" onClick={() => { wanted.current = false; }}><Pause aria-hidden="true" />Interrompre après cette partie</Button> : <>
          {assistant && <Button type="button" onClick={() => void run(true)}><Play aria-hidden="true" />{done > 0 || error ? 'Reprendre avec l’assistant' : 'Analyser avec l’assistant'}</Button>}
          <Button type="button" variant={assistant ? 'outline' : 'default'} onClick={() => void run(false)}><FileSearch aria-hidden="true" />Repérer par mots-clés, sans IA</Button>
        </>}
      </div>}
      {!assistant && !running && <p className="text-muted-foreground text-sm">L’assistant n’est pas activé sur cette installation. Le repérage par mots-clés fonctionne sans lui.</p>}
    </div>
  );
}

function PasteForm({ companyId, id, next, onPasted, onClose }: { companyId: string; id: string; next: number; onPasted: (analysis: Analysis) => void; onClose: () => void }) {
  const [page, setPage] = useState(String(next));
  const [text, setText] = useState('');
  const send = useMutation({ mutationFn: () => api<Analysis>('/api/dao/analyses/page', { method: 'POST', body: { companyId, id, page: Number(page), text } }), onSuccess: onPasted });
  return (
    <Dialog open onOpenChange={open => { if (!open && !send.isPending) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (!send.isPending) send.mutate(); }}>
          <DialogHeader><DialogTitle>Coller le texte d’une page</DialogTitle><DialogDescription>Ouvrez le PDF, copiez le texte de la page et collez-le ici. Les passages qui expriment une obligation sont relevés par mots-clés, sans IA, et restent à valider.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="paste-page">Numéro de la page</Label><Input id="paste-page" type="number" inputMode="numeric" min={1} max={300} required value={page} onChange={event => setPage(event.target.value)} className="w-28" /></div>
          <div className="space-y-1.5"><Label htmlFor="paste-text">Texte de la page</Label><Textarea id="paste-text" required maxLength={15_000} rows={12} value={text} onChange={event => setText(event.target.value)} /></div>
          {send.isError && <ErrorState message={errorMessage(send.error)} />}
          <DialogFooter><Button type="button" variant="outline" disabled={send.isPending} onClick={onClose}>Annuler</Button><Button type="submit" disabled={send.isPending || !text.trim()}>{send.isPending ? 'Recherche…' : 'Enregistrer et rechercher'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const usePage = (companyId: string, analysisId: string, page: number, enabled = true) => useQuery({
  queryKey: ['dao-page', companyId, analysisId, page], enabled,
  queryFn: ({ signal }) => api<PageContent>(withQuery('/api/dao/analyses/detail', { companyId, id: analysisId, page }), { signal }),
});

/** What the search left aside on one page. The passages are loaded when the page is opened. */
function RemainingPage({ companyId, analysisId, page, count, canWrite, initiallyOpen, onAdd }: { companyId: string; analysisId: string; page: number; count: number; canWrite: boolean; initiallyOpen: boolean; onAdd: (passage: Passage) => void }) {
  const [open, setOpen] = useState(initiallyOpen);
  const content = usePage(companyId, analysisId, page, open);
  return (
    <li className="rounded-lg border">
      <h3><button type="button" aria-expanded={open} aria-controls={`remaining-${page}`} onClick={() => setOpen(!open)} className="hover:bg-muted flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium focus-visible:outline-2">Page {page}<span className="text-muted-foreground flex items-center gap-2 font-normal">{count} passage{count > 1 ? 's' : ''}<ChevronDown className={cn('size-4', open && 'rotate-180')} aria-hidden="true" /></span></button></h3>
      <div id={`remaining-${page}`} hidden={!open} className="border-t px-3">
        {content.isError ? <ErrorState message={errorMessage(content.error)} onRetry={() => void content.refetch()} /> : !content.data ? <LoadingState /> : <ul className="divide-y">{content.data.remaining.map((passage, index) => (
          <li key={`${index}-${passage.text}`} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <p id={`passage-${page}-${index}`} className="min-w-0 text-sm break-words">{passage.text}</p>
            {canWrite && <Button type="button" size="sm" variant="outline" className="self-start" aria-describedby={`passage-${page}-${index}`} onClick={() => onAdd({ ...passage, page, index })}><Plus aria-hidden="true" />Ajouter comme exigence</Button>}
          </li>
        ))}</ul>}
      </div>
    </li>
  );
}

function PageText({ companyId, analysisId, page, onClose }: { companyId: string; analysisId: string; page: number; onClose: () => void }) {
  const text = usePage(companyId, analysisId, page);
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Page {page}</DialogTitle><DialogDescription>Texte lu automatiquement ou collé par une personne. Le document d’origine fait foi.</DialogDescription></DialogHeader>
        {text.isPending ? <LoadingState /> : text.isError ? <ErrorState message={errorMessage(text.error)} onRetry={() => void text.refetch()} /> : <p className="text-sm break-words whitespace-pre-wrap">{text.data.text.trim() || 'Aucun texte lu sur cette page.'}</p>}
      </DialogContent>
    </Dialog>
  );
}

type Form = { title: string; section: string; mandatory: string; page: string; quote: string };
function RequirementForm({ requirement, passage, pages, pending, onSubmit, onClose, onClosed }: { requirement: DaoRequirement | null; passage: Passage | null; pages: number; pending: boolean; onSubmit: (form: Form) => void; onClose: () => void; onClosed: () => void }) {
  const source = requirement ?? (passage && { ...passage, quote: passage.text });
  const [form, setForm] = useState<Form>({ title: source?.title ?? '', section: source?.section ?? 'administrative', mandatory: source?.mandatory ?? 'yes', page: String(source?.page ?? ''), quote: source?.quote ?? '' });
  const set = (patch: Partial<Form>) => setForm(current => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl" onCloseAutoFocus={event => { if (passage) { event.preventDefault(); onClosed(); } }}>
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); if (!pending) onSubmit(form); }}>
          <DialogHeader><DialogTitle>{requirement ? 'Préciser l’exigence' : 'Ajouter une exigence'}</DialogTitle><DialogDescription>{source ? `La citation et la page restent celles du dossier.${passage ? ' Vérifiez la nature et le caractère proposés.' : ''}` : 'Copiez le passage du dossier mot pour mot et indiquez sa page.'}</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="requirement-title">Intitulé</Label><Input id="requirement-title" required maxLength={500} value={form.title} onChange={event => set({ title: event.target.value })} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="requirement-section">Nature</Label><NativeSelect id="requirement-section" value={form.section} onChange={event => set({ section: event.target.value })}>{Object.entries(sectionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect></div>
            <div className="space-y-1.5"><Label htmlFor="requirement-mandatory">Caractère</Label><NativeSelect id="requirement-mandatory" value={form.mandatory} onChange={event => set({ mandatory: event.target.value })}>{Object.entries(mandatoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect></div>
          </div>
          {source ? <blockquote className="border-l-2 pl-3 text-sm break-words">« {source.quote} » <span className="text-muted-foreground">page {source.page}</span></blockquote> : <>
            <div className="space-y-1.5"><Label htmlFor="requirement-page">Page</Label><Input id="requirement-page" type="number" inputMode="numeric" min={1} max={pages || 300} required value={form.page} onChange={event => set({ page: event.target.value })} className="w-28" /></div>
            <div className="space-y-1.5"><Label htmlFor="requirement-quote">Passage du dossier</Label><Textarea id="requirement-quote" required maxLength={1500} rows={4} value={form.quote} onChange={event => set({ quote: event.target.value })} /></div>
          </>}
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Annuler</Button><Button type="submit" disabled={pending}>{pending ? 'Enregistrement…' : 'Enregistrer'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RequirementCard({ item, canWrite, pending, readable, onChange, onEdit, onPage }: { item: DaoRequirement; canWrite: boolean; pending: boolean; readable: boolean; onChange: (change: Change) => void; onEdit: () => void; onPage: () => void }) {
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={item.review === 'validated' ? 'default' : item.review === 'rejected' ? 'outline' : 'secondary'}>{item.review === 'validated' ? 'Validée' : item.review === 'rejected' ? 'Écartée' : 'À valider'}</Badge>
        <Badge variant="outline">{sectionLabels[item.section]}</Badge><Badge variant="outline">{mandatoryLabels[item.mandatory]}</Badge>
      </div>
      {item.title !== item.quote && <h3 className="font-medium break-words">{item.title}</h3>}
      <blockquote className="border-l-2 pl-3 text-sm break-words">« {item.quote} »</blockquote>
      <p className="text-muted-foreground text-xs">{readable ? <button type="button" className="underline underline-offset-2" onClick={onPage}>Page {item.page}</button> : `Page ${item.page}`} · {originLabels[item.origin]}{!item.compared && ' · citation non comparée au document par l’application'}</p>
      {canWrite && <div className="flex flex-wrap gap-2">
        {item.review === 'pending' ? <>
          <Button size="sm" disabled={pending} onClick={() => onChange({ id: item.id, review: 'validated' })}><Check aria-hidden="true" />Valider</Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => onChange({ id: item.id, review: 'rejected' })}><X aria-hidden="true" />Écarter</Button>
        </> : <Button size="sm" variant="outline" disabled={pending} onClick={() => onChange({ id: item.id, review: 'pending' })}><Undo2 aria-hidden="true" />Revenir sur la décision</Button>}
        <Button size="sm" variant="ghost" disabled={pending} onClick={onEdit}><Pencil aria-hidden="true" />Préciser</Button>
      </div>}
    </li>
  );
}

function MatrixRow({ item, evidence, canWrite, pending, onChange }: { item: DaoRequirement; evidence: Evidence; canWrite: boolean; pending: boolean; onChange: (change: Change) => void }) {
  const chosen = item.evidence ? `${item.evidence.kind}:${item.evidence.id}` : '';
  const listed = !chosen || evidence.knowledge.some(entry => chosen === `knowledge:${entry.id}`) || evidence.vault.some(entry => chosen === `vault:${entry.id}`);
  const missing = item.compliance === 'met' && !item.evidence && item.mandatory !== 'no';
  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0 lg:grid-cols-[minmax(0,1fr)_11rem_16rem]">
      <div className="min-w-0 space-y-1"><p className="text-sm font-medium break-words">{item.title}</p><p className="text-muted-foreground text-xs">{sectionLabels[item.section]} · {mandatoryLabels[item.mandatory]} · page {item.page}</p>{missing && <p className="text-xs text-amber-700 dark:text-amber-400">Justificatif manquant</p>}</div>
      <div className="space-y-1.5"><Label htmlFor={`compliance-${item.id}`}>Conformité</Label><NativeSelect id={`compliance-${item.id}`} disabled={!canWrite || pending} value={item.compliance} onChange={event => onChange({ id: item.id, compliance: event.target.value })}><option value="unknown">À déterminer</option><option value="met">Conforme</option><option value="unmet">Non conforme</option></NativeSelect></div>
      <div className="space-y-1.5"><Label htmlFor={`evidence-${item.id}`}>Justificatif</Label>
        <NativeSelect id={`evidence-${item.id}`} disabled={!canWrite || pending} value={chosen} onChange={event => { const [kind, ...rest] = event.target.value.split(':'); onChange({ id: item.id, evidence: event.target.value ? { kind, id: rest.join(':') } : null }); }}>
          <option value="">Aucun</option>
          {!listed && item.evidence && <option value={chosen}>{item.evidence.label} (plus disponible)</option>}
          {evidence.vault.length > 0 && <optgroup label="Coffre administratif">{evidence.vault.map(entry => <option key={entry.id} value={`vault:${entry.id}`}>{entry.label}{entry.expiresOn ? ` (expire le ${day(entry.expiresOn)})` : ''}</option>)}</optgroup>}
          {evidence.knowledge.length > 0 && <optgroup label="Bibliothèque">{evidence.knowledge.map(entry => <option key={entry.id} value={`knowledge:${entry.id}`}>{entry.title}</option>)}</optgroup>}
        </NativeSelect>
      </div>
    </li>
  );
}

/** The bid of the analysis. One received without a bid can be attached once. */
function BidLine({ companyId, analysis, drafts, canWrite, onAttached, onFailed }: { companyId: string; analysis: Analysis; drafts: Draft[]; canWrite: boolean; onAttached: (analysis: Analysis) => void; onFailed: (error: unknown) => void }) {
  const [draftId, setDraftId] = useState('');
  const line = useRef<HTMLDivElement>(null);
  const attach = useMutation({
    mutationFn: () => api<Analysis>('/api/dao/analyses/attach', { method: 'POST', body: { companyId, id: analysis.id, revision: analysis.revision, bidDraftId: draftId } }),
    // The form goes away: the keyboard stays on the line that replaces it.
    onSuccess: result => { line.current?.focus(); onAttached(result); toast.success('Analyse rattachée à la candidature.'); }, onError: onFailed,
  });
  const open = drafts.filter(draft => draft.stage === 'drafting');
  return (
    <div ref={line} tabIndex={-1} className="text-sm outline-none">
      {analysis.bidDraftId ? <p className="break-words">Candidature : <span className="font-medium">{drafts.find(draft => draft.id === analysis.bidDraftId)?.title ?? 'rattachée'}</span></p> : (
        <form className="space-y-3 rounded-lg border border-amber-500/50 p-3" onSubmit={event => { event.preventDefault(); if (draftId && !attach.isPending) attach.mutate(); }}>
          <p className="flex items-start gap-2 font-medium"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />Cette analyse n’est rattachée à aucune candidature : ses exigences n’apparaissent ni dans un mémoire ni dans un dossier.</p>
          {canWrite && (open.length === 0 ? <p className="text-muted-foreground">Aucune candidature en rédaction. Créez-en une depuis une opportunité, puis revenez ici.</p> : <>
            <div className="max-w-xl space-y-1.5"><Label htmlFor="attach-draft">Rattacher à la candidature</Label><NativeSelect id="attach-draft" required aria-describedby="attach-help" value={draftId} onChange={event => setDraftId(event.target.value)}><option value="" disabled>Choisir…</option>{open.map(draft => <option key={draft.id} value={draft.id}>{draft.title}</option>)}</NativeSelect></div>
            <p id="attach-help" className="text-muted-foreground">Ce choix est définitif : le mémoire pourra citer ces exigences.</p>
            <Button type="submit" size="sm" disabled={!draftId || attach.isPending}><Link2 aria-hidden="true" />{attach.isPending ? 'Rattachement…' : 'Rattacher'}</Button>
          </>)}
        </form>
      )}
    </div>
  );
}

function AnalysisView({ companyId, id, assistant, drafts, onAttached, onDeleted }: { companyId: string; id: string; assistant: boolean; drafts: Draft[]; onAttached: (analysis: Analysis) => void; onDeleted: () => void }) {
  const client = useQueryClient();
  const { can } = useCompany();
  const canWrite = can('bid:write');
  const key = ['dao-analysis', companyId, id];
  const detail = useQuery({ queryKey: key, queryFn: ({ signal }) => api<Detail>(withQuery('/api/dao/analyses/detail', { companyId, id }), { signal }) });
  const [filter, setFilter] = useState('pending');
  const [section, setSection] = useState('');
  const [form, setForm] = useState<{ requirement: DaoRequirement | null; passage?: Passage } | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const [pasting, setPasting] = useState(false);
  const addPart = useRef<HTMLInputElement>(null), passages = useRef<HTMLDivElement>(null);

  const update = (analysis: Analysis) => {
    client.setQueryData<Detail>(key, current => current && { ...current, analysis });
    void client.invalidateQueries({ queryKey: ['dao-analyses', companyId] });
  };
  const failed = (error: unknown) => { toast.error(errorMessage(error)); if (error instanceof ApiError && error.status === 409) void client.invalidateQueries({ queryKey: key }); };
  const review = useMutation({
    mutationFn: (input: { changes?: Change[]; add?: object }) => api<Analysis>('/api/dao/analyses/review', { method: 'POST', body: { companyId, id, revision: detail.data?.analysis.revision ?? 0, ...input } }),
    // The passages are refreshed before the form closes: the keyboard then lands on the next one.
    onSuccess: async analysis => { update(analysis); await client.invalidateQueries({ queryKey: ['dao-page', companyId, id] }); setForm(null); }, onError: failed,
  });
  const addFile = useMutation({
    mutationFn: (file: File) => { const body = new FormData(); body.set('companyId', companyId); body.set('analysisId', id); body.set('file', file); return uploadForm('/api/dao/analyses', body).then(response => response.json() as Promise<Analysis>); },
    onSuccess: analysis => { update(analysis); toast.success('Partie ajoutée.'); }, onError: failed,
  });
  const remove = useMutation({
    mutationFn: () => api('/api/dao/analyses/delete', { method: 'POST', body: { companyId, id } }),
    onSuccess: () => { toast.success('Analyse supprimée.'); onDeleted(); }, onError: failed,
  });

  if (detail.isPending) return <LoadingState />;
  if (detail.isError) return <ErrorState message={errorMessage(detail.error)} onRetry={() => void detail.refetch()} />;
  const { analysis, evidence } = detail.data, { summary } = analysis;
  const doubtful = analysis.pages.filter(item => item.reason !== null);
  const shown = analysis.requirements.filter(item => (filter === 'all' || item.review === filter) && (!section || item.section === section)).sort((a, b) => a.page - b.page);
  const validated = analysis.requirements.filter(item => item.review === 'validated').sort((a, b) => a.section.localeCompare(b.section) || a.page - b.page);
  const busy = review.isPending, unread = analysis.status === 'manual', count = analysis.pages.length;
  // Counted once the search is over: before that, the pages have simply not been searched.
  const searched = unread || analysis.status === 'review';
  const toBrowse = searched ? analysis.pages.filter(item => item.remaining > 0) : [], remaining = toBrowse.reduce((total, item) => total + item.remaining, 0);
  const remainingText = `${remaining} passage${remaining > 1 ? 's' : ''} non retenu${remaining > 1 ? 's' : ''} à parcourir`;
  const focusPassage = ({ page: number, index }: Passage) => {
    const buttons = passages.current?.querySelectorAll<HTMLElement>(`#remaining-${number} button`);
    (buttons?.[Math.min(index, buttons.length - 1)] ?? passages.current?.querySelector<HTMLElement>('button') ?? passages.current)?.focus();
  };

  return (
    <Panel title={analysis.fileName} description={`${count} page${count > 1 ? 's' : ''} ${unread ? 'collée' : 'lue'}${count > 1 ? 's' : ''} · déposé le ${day(analysis.createdAt)}`}
      actions={canWrite && <div className="flex flex-wrap gap-2">
        {unread ? <Button size="sm" variant="outline" onClick={() => setPasting(true)}><ClipboardPaste aria-hidden="true" />Coller le texte d’une page</Button> : <>
          <input ref={addPart} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-label="Partie suivante du dossier" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) addFile.mutate(file); }} />
          <Button size="sm" variant="outline" disabled={addFile.isPending} onClick={() => addPart.current?.click()}><FileUp aria-hidden="true" />{addFile.isPending ? 'Lecture…' : 'Ajouter une partie'}</Button>
        </>}
        <AlertDialog>
          <AlertDialogTrigger asChild><Button size="sm" variant="ghost" disabled={remove.isPending}><Trash2 aria-hidden="true" />Supprimer</Button></AlertDialogTrigger>
          <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Supprimer cette analyse ?</AlertDialogTitle><AlertDialogDescription>Le texte lu, les exigences et vos décisions seront supprimés. Les mémoires techniques déjà rédigés ne changent pas.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Annuler</AlertDialogCancel><AlertDialogAction onClick={() => remove.mutate()}>Supprimer</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
        </AlertDialog>
      </div>}>
      <div className="space-y-5">
        <BidLine companyId={companyId} analysis={analysis} drafts={drafts} canWrite={canWrite} onFailed={failed} onAttached={result => { update(result); void client.invalidateQueries({ queryKey: ['memoir', companyId] }); onAttached(result); }} />
        <ProgressPanel companyId={companyId} analysis={analysis} assistant={assistant} canWrite={canWrite} onUpdate={update} />
        {remaining > 0 && <p role="status" className="flex items-start gap-2 text-sm font-medium"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />{remainingText} : la recherche a pu y laisser des exigences.{unread && ' Les pages que vous n’avez pas collées ne sont pas examinées.'}</p>}
        {doubtful.length > 0 && <div className="space-y-2 rounded-lg border border-amber-500/50 p-3 text-sm">
          <p className="flex items-center gap-2 font-medium"><TriangleAlert className="size-4 text-amber-600" aria-hidden="true" />{doubtful.length} page{doubtful.length > 1 ? 's' : ''} à comparer avec l’original</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">{doubtful.map(item => <li key={item.page}><button type="button" className="underline underline-offset-2" onClick={() => setPage(item.page)}>Page {item.page}</button> : {reasonLabels[item.reason ?? '']}{item.confidence !== null && ` (${Math.round(item.confidence)} %)`}</li>)}</ul>
        </div>}
        <Tabs defaultValue="requirements">
          <TabsList className="h-auto flex-wrap justify-start"><TabsTrigger value="requirements">Exigences ({summary.total})</TabsTrigger><TabsTrigger value="remaining">Passages non retenus ({remaining})</TabsTrigger><TabsTrigger value="matrix">Matrice de conformité ({summary.validated})</TabsTrigger></TabsList>
          <TabsContent value="requirements" className="space-y-4 pt-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-44 space-y-1.5"><Label htmlFor="requirement-filter">Afficher</Label><NativeSelect id="requirement-filter" value={filter} onChange={event => setFilter(event.target.value)}><option value="pending">À valider ({summary.pending})</option><option value="validated">Validées ({summary.validated})</option><option value="rejected">Écartées ({summary.rejected})</option><option value="all">Toutes ({summary.total})</option></NativeSelect></div>
              <div className="w-44 space-y-1.5"><Label htmlFor="section-filter">Nature</Label><NativeSelect id="section-filter" value={section} onChange={event => setSection(event.target.value)}><option value="">Toutes</option>{Object.entries(sectionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect></div>
              {canWrite && <Button type="button" variant="outline" onClick={() => setForm({ requirement: null })}><Plus aria-hidden="true" />Ajouter une exigence</Button>}
            </div>
            {shown.length === 0 ? <p className="text-muted-foreground text-sm">{summary.total === 0 ? 'Aucune exigence relevée pour le moment.' : 'Aucune exigence dans cette sélection.'}</p>
              : <ul className="divide-y">{shown.map(item => <RequirementCard key={item.id} item={item} canWrite={canWrite} pending={busy} readable={analysis.pages.some(read => read.page === item.page)} onChange={change => review.mutate({ changes: [change] })} onEdit={() => setForm({ requirement: item })} onPage={() => setPage(item.page)} />)}</ul>}
          </TabsContent>
          <TabsContent value="remaining" className="pt-3">
            <div ref={passages} tabIndex={-1} className="space-y-4 outline-none">
              {!searched ? <p className="text-muted-foreground text-sm">Lancez ou terminez d’abord la recherche des exigences.</p> : remaining === 0 ? <p className="text-muted-foreground text-sm">{count === 0 ? 'Aucune page à parcourir pour le moment.' : 'Chaque passage des pages examinées figure dans les exigences, validées, écartées ou à valider.'}</p> : <>
                <p className="text-muted-foreground text-sm">Ces passages n’ont pas été reconnus comme des exigences. Parcourez-les page par page et ajoutez ceux qui en sont.</p>
                <ul className="space-y-2">{toBrowse.map((item, index) => <RemainingPage key={item.page} companyId={companyId} analysisId={id} page={item.page} count={item.remaining} canWrite={canWrite} initiallyOpen={index === 0} onAdd={passage => setForm({ requirement: null, passage })} />)}</ul>
              </>}
            </div>
          </TabsContent>
          <TabsContent value="matrix" className="space-y-4 pt-3">
            {validated.length === 0 ? <EmptyState icon={ListChecks} title="Aucune exigence validée">La matrice reprend les exigences que vous avez validées.</EmptyState> : <>
              <p className="text-sm">{summary.unmet > 0 ? <strong className="text-destructive">{summary.unmet} exigence{summary.unmet > 1 ? 's' : ''} obligatoire{summary.unmet > 1 ? 's' : ''} non conforme{summary.unmet > 1 ? 's' : ''}. </strong> : null}{summary.toJustify > 0 ? `${summary.toJustify} à déterminer ou à justifier.` : summary.unmet === 0 ? 'Chaque exigence obligatoire validée est déclarée conforme et justifiée.' : ''}{summary.pending > 0 && ` ${summary.pending} exigence${summary.pending > 1 ? 's' : ''} relevée${summary.pending > 1 ? 's' : ''} reste${summary.pending > 1 ? 'nt' : ''} à valider.`}{remaining > 0 && ` ${remainingText}.`}</p>
              <ul className="divide-y">{validated.map(item => <MatrixRow key={item.id} item={item} evidence={evidence} canWrite={canWrite} pending={busy} onChange={change => review.mutate({ changes: [change] })} />)}</ul>
              <p className="text-muted-foreground text-xs">Cette matrice reprend vos déclarations. Elle ne vaut pas décision d’éligibilité de l’acheteur.</p>
              {analysis.bidDraftId && workspacePageExists('memoir') && <Button asChild variant="outline"><Link href={withDraft(workspaceHref('memoir'), analysis.bidDraftId)}><PenLine aria-hidden="true" />Étape suivante : le mémoire technique</Link></Button>}
            </>}
          </TabsContent>
        </Tabs>
      </div>
      {form && <RequirementForm key={form.requirement?.id ?? 'new'} requirement={form.requirement} passage={form.passage ?? null} onClosed={() => { if (form.passage) focusPassage(form.passage); }} pages={unread ? 0 : count} pending={busy} onClose={() => setForm(null)}
        onSubmit={({ page: number, quote, ...fields }) => review.mutate(form.requirement ? { changes: [{ id: form.requirement.id, ...fields }] } : { add: { ...fields, page: Number(number), quote } })} />}
      {pasting && <PasteForm companyId={companyId} id={id} next={(analysis.pages.at(-1)?.page ?? 0) + 1} onClose={() => setPasting(false)} onPasted={result => { update(result); setPasting(false); const found = result.summary.total - summary.total; toast.success(found > 0 ? `${found} exigence${found > 1 ? 's' : ''} relevée${found > 1 ? 's' : ''}, à valider.` : 'Page enregistrée. Aucune nouvelle exigence repérée : vérifiez la page.'); }} />}
      {page !== null && <PageText companyId={companyId} analysisId={id} page={page} onClose={() => setPage(null)} />}
    </Panel>
  );
}

export function DaoCompliance({ initialDraftId }: { initialDraftId: string }) {
  const client = useQueryClient();
  const { companyId, can } = useCompany();
  const [chosen, setChosen] = useState<string | null>(null);
  const [draftId, setDraftId] = useState(initialDraftId);
  const listing = useQuery({ queryKey: ['dao-analyses', companyId], queryFn: ({ signal }) => api<Listing>(withQuery('/api/dao/analyses', { companyId }), { signal }) });
  const drafts = useQuery({ queryKey: ['drafts', companyId], queryFn: ({ signal }) => api<Draft[]>(withQuery('/api/bids/drafts', { companyId }), { signal }) });
  const analyses = listing.data?.analyses ?? [];
  // An unknown bid, or one of another company, is simply ignored.
  const bid = drafts.data?.find(draft => draft.id === draftId);
  const current = chosen ?? (bid ? analyses.find(item => item.bidDraftId === bid.id) : analyses[0])?.id ?? null;
  const show = (analysis: { id: string; bidDraftId: string | null }) => { setChosen(analysis.id); setDraftId(analysis.bidDraftId ?? ''); rememberDraft(analysis.bidDraftId); };
  return (
    <WorkspacePage>
      <PageHeader title="Conformité du DAO" description="Relevez les exigences du dossier avec leur page, validez-les, puis indiquez votre conformité et vos justificatifs." />
      {listing.isPending || drafts.isPending ? <LoadingState /> : listing.isError || drafts.isError ? <ErrorState message={errorMessage(listing.error ?? drafts.error)} onRetry={() => { void listing.refetch(); void drafts.refetch(); }} /> : <>
        {can('bid:write') && <UploadPanel companyId={companyId} services={listing.data.services} drafts={drafts.data} initialDraftId={draftId} onStored={analysis => { show(analysis); void client.invalidateQueries({ queryKey: ['dao-analyses', companyId] }); }} />}
        {(analyses.length > 1 || (analyses.length > 0 && !current)) && <div className="max-w-xl space-y-1.5"><Label htmlFor="analysis-choice">Dossier affiché</Label><NativeSelect id="analysis-choice" value={current ?? ''} onChange={event => { const next = analyses.find(item => item.id === event.target.value); if (next) show(next); }}>{!current && <option value="" disabled>Choisir…</option>}{analyses.map(item => <option key={item.id} value={item.id}>{item.fileName} — {day(item.createdAt)} — {statusLabels[item.status] ?? item.status}</option>)}</NativeSelect></div>}
        {current ? <AnalysisView key={current} companyId={companyId} id={current} assistant={listing.data.services.assistant} drafts={drafts.data} onAttached={show} onDeleted={() => { setChosen(null); void client.invalidateQueries({ queryKey: ['dao-analyses', companyId] }); }} />
          : bid && analyses.length > 0 ? <EmptyState icon={FileSearch} title="Aucun dossier pour cette candidature">Déposez le dossier d’appel d’offres de « {bid.title} », ou choisissez un dossier déjà déposé.</EmptyState>
          : <EmptyState icon={FileSearch} title="Aucun dossier déposé">Déposez le PDF d’un appel d’offres pour en relever les exigences.</EmptyState>}
      </>}
    </WorkspacePage>
  );
}
