'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, BookOpen, FileText, FolderKanban, History, Plus, Save, Sparkles, TriangleAlert, X } from 'lucide-react';
import { toast } from 'sonner';
import { useCompany } from '@/components/company-context';
import { QueryError } from '@/components/form-parts';
import { NativeSelect } from '@/components/native-select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, LoadingState, PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import { api, ApiError, errorMessage, withQuery } from '@/lib/api-client';
import type { SectionCitation, SectionView } from '@/lib/bid-sections';
import { rememberDraft, withDraft } from '@/lib/draft-address';
import { knowledgeKindLabels, type KnowledgeKind } from '@/lib/knowledge-kinds';
import { confirmLoss, useUnsavedGuard } from '@/lib/unsaved-guard';
import { unverifiedSentences } from '@/lib/memoir-claims';
import type { Memoir } from '@/lib/memoir-workspace';
import { cn } from '@/lib/utils';
import { workspaceHref, workspacePageExists } from '@/lib/workspace-navigation';

type MemoirData = Memoir & { assistant: boolean };
type Section = Memoir['sections'][number];
type Origin = 'manual' | 'generated' | 'restored';
/** Text being edited, kept per section so that changing section loses nothing. `base` is the version it was written from. */
type Working = { body: string; citations: SectionCitation[]; base: number; origin: Origin };
type Proposal = { body: string; citations: SectionCitation[]; opening: boolean; model: string; elapsedMs: number; omitted: boolean };
type Version = { version: number; body: string; origin: string; author: string; createdAt: string };

const statusLabels: Record<string, string> = { empty: 'À rédiger', draft: 'À valider', validated: 'Validée' };
const originLabels: Record<string, string> = { manual: 'saisie', generated: 'proposition de l’assistant relue', offline: 'saisie hors ligne', restored: 'version restaurée' };
const moment = (value: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const citationKey = (item: SectionCitation) => item.source === 'knowledge' ? `${item.contentId}:${item.quote}` : `${item.analysisId}:${item.requirementId}`;
const merge = (first: SectionCitation[], second: SectionCitation[]) => [...first, ...second.filter(item => !first.some(known => citationKey(known) === citationKey(item)))];

function SourcePicker({ memoir, assistant, generating, onInsert, onGenerate, onClose }: { memoir: MemoirData; assistant: boolean; generating: boolean; onInsert: (texts: string[], citations: SectionCitation[]) => void; onGenerate: (contentIds: string[]) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const toggle = (key: string) => setChosen(current => { const next = new Set(current); if (!next.delete(key)) next.add(key); return next; });
  const contents = memoir.contents.filter(item => chosen.has(`content:${item.id}`));
  const requirements = memoir.requirements.filter(item => chosen.has(`requirement:${item.analysisId}:${item.id}`));
  return (
    <Dialog open onOpenChange={open => { if (!open && !generating) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Sources de la section</DialogTitle><DialogDescription>Contenus approuvés de votre bibliothèque et exigences validées du dossier. Un extrait inséré est recopié mot pour mot et cité.</DialogDescription></DialogHeader>
        <section className="space-y-2" aria-label="Bibliothèque"><h3 className="text-sm font-semibold">Bibliothèque approuvée</h3>
          {memoir.contents.length === 0 ? <p className="text-muted-foreground text-sm">Aucun contenu approuvé. <Link className="underline underline-offset-2" href={workspaceHref('library')}>Ouvrir la bibliothèque</Link></p> : <ul className="space-y-2">{memoir.contents.map(item => (
            <li key={item.id} className="flex items-start gap-3 rounded-md border p-3"><Checkbox id={`content-${item.id}`} className="mt-0.5" checked={chosen.has(`content:${item.id}`)} onCheckedChange={() => toggle(`content:${item.id}`)} /><label htmlFor={`content-${item.id}`} className="min-w-0 space-y-1 text-sm"><span className="block font-medium break-words">{item.title}</span><span className="text-muted-foreground block text-xs">{knowledgeKindLabels[item.kind as KnowledgeKind] ?? item.kind}</span><span className="line-clamp-3 block break-words">{item.text}</span></label></li>
          ))}</ul>}
        </section>
        <section className="space-y-2" aria-label="Exigences"><h3 className="text-sm font-semibold">Exigences validées du dossier</h3>
          {memoir.requirements.length === 0 ? <p className="text-muted-foreground text-sm">Aucune exigence validée pour cette candidature. <Link className="underline underline-offset-2" href={withDraft(workspaceHref('compliance'), memoir.draft.id)}>Ouvrir la conformité du DAO</Link></p> : <ul className="space-y-2">{memoir.requirements.map(item => (
            <li key={item.analysisId + item.id} className="flex items-start gap-3 rounded-md border p-3"><Checkbox id={`requirement-${item.id}`} className="mt-0.5" checked={chosen.has(`requirement:${item.analysisId}:${item.id}`)} onCheckedChange={() => toggle(`requirement:${item.analysisId}:${item.id}`)} /><label htmlFor={`requirement-${item.id}`} className="min-w-0 space-y-1 text-sm"><span className="block break-words">{item.quote}</span><span className="text-muted-foreground block text-xs">{item.fileName}, page {item.page}</span></label></li>
          ))}</ul>}
        </section>
        {generating && <LoadingState label="L’assistant prépare une proposition… Cela peut prendre plusieurs minutes." />}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={generating} onClick={onClose}>Annuler</Button>
          {assistant && <Button type="button" variant="outline" disabled={generating || contents.length === 0} onClick={() => onGenerate(contents.map(item => item.id))}><Sparkles aria-hidden="true" />Proposer un texte</Button>}
          <Button type="button" disabled={generating || contents.length + requirements.length === 0} onClick={() => onInsert(
            [...requirements.map(item => item.quote), ...contents.map(item => item.text)],
            [...requirements.map(item => ({ source: 'dao' as const, analysisId: item.analysisId, requirementId: item.id, page: item.page, quote: item.quote })), ...contents.map(item => ({ source: 'knowledge' as const, contentId: item.id, title: item.title, quote: item.text }))],
          )}><Plus aria-hidden="true" />Insérer les extraits</Button>
        </DialogFooter>
        {!assistant && <p className="text-muted-foreground text-xs">L’assistant de rédaction n’est pas activé sur cette installation. Tout le reste fonctionne sans lui.</p>}
      </DialogContent>
    </Dialog>
  );
}

function Versions({ companyId, draftId, section, canRestore, onRestore, onClose }: { companyId: string; draftId: string; section: Section; canRestore: boolean; onRestore: (version: Version) => void; onClose: () => void }) {
  const versions = useQuery({ queryKey: ['memoir-versions', companyId, draftId, section.sectionKey, section.version], queryFn: ({ signal }) => api<{ versions: Version[] }>(withQuery('/api/memoir/versions', { companyId, bidDraftId: draftId, sectionKey: section.sectionKey }), { signal }) });
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Versions : {section.title}</DialogTitle><DialogDescription>Chaque enregistrement est conservé. Reprendre une version crée un nouveau texte à enregistrer.</DialogDescription></DialogHeader>
        {versions.isPending ? <LoadingState /> : versions.isError ? <QueryError error={versions.error} retry={versions.refetch} /> : <ol className="divide-y">{versions.data.versions.map(item => (
          <li key={item.version} className="space-y-2 py-3 first:pt-0"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">Version {item.version}<span className="text-muted-foreground font-normal"> — {item.author}, {moment(item.createdAt)}, {originLabels[item.origin] ?? item.origin}</span></p>{canRestore && item.version !== section.version && <Button size="sm" variant="outline" onClick={() => onRestore(item)}>Reprendre ce texte</Button>}</div><p className="max-h-40 overflow-y-auto text-sm break-words whitespace-pre-wrap">{item.body || 'Texte vide'}</p></li>
        ))}</ol>}
      </DialogContent>
    </Dialog>
  );
}

function Editor({ companyId, memoir, section, working, onWorking, onSaved }: { companyId: string; memoir: MemoirData; section: Section; working: Working | undefined; onWorking: (value: Working | undefined) => void; onSaved: () => Promise<unknown> }) {
  const { can } = useCompany();
  const [dialog, setDialog] = useState<'sources' | 'versions' | 'validate' | null>(null);
  const [server, setServer] = useState<SectionView | null>(null);
  const drafting = memoir.draft.stage === 'drafting', canWrite = can('bid:write') && drafting;
  const value: Working = working ?? { body: section.body, citations: section.citations, base: section.version, origin: 'manual' };
  const changed = working !== undefined;
  const set = (patch: Partial<Working>) => onWorking({ ...value, ...patch });
  // Until it is saved, the text on screen is checked here with the same rule as the server.
  const unverified = changed ? unverifiedSentences(value.body, value.citations.map(item => item.quote)) : section.unverified;
  // Nothing to source at all: saying that each sentence is quoted would be untrue.
  const onlyTitles = unverifiedSentences(value.body, []).length === 0;
  const scope = { companyId, bidDraftId: memoir.draft.id, sectionKey: section.sectionKey };

  const save = useMutation({
    mutationFn: () => api('/api/memoir/save', { method: 'POST', body: { ...scope, body: value.body, citations: value.citations, expectedVersion: value.base, origin: value.origin } }),
    onSuccess: async () => { await onSaved(); onWorking(undefined); setServer(null); toast.success('Section enregistrée.'); },
    onError: error => {
      if (error instanceof ApiError && error.body.code === 'version_conflict' && error.body.server) setServer(error.body.server as SectionView);
      else toast.error(errorMessage(error));
    },
  });
  const validate = useMutation({
    mutationFn: () => api('/api/memoir/validate', { method: 'POST', body: { ...scope, expectedVersion: section.version, acceptUnverified: section.unverified.length > 0 } }),
    onSuccess: () => { toast.success('Section validée.'); void onSaved(); },
    onError: error => { toast.error(errorMessage(error)); void onSaved(); },
  });
  const insert = (texts: string[], citations: SectionCitation[], origin: Origin) => set({ body: [value.body.trim(), ...texts].filter(Boolean).join('\n\n'), citations: merge(value.citations, citations), origin });
  const generate = useMutation({
    mutationFn: (contentIds: string[]) => api<Proposal>('/api/memoir/generate', { method: 'POST', body: { ...scope, contentIds } }),
    onSuccess: proposal => {
      insert([proposal.body], proposal.citations, 'generated'); setDialog(null);
      toast.success(`Proposition ajoutée (${proposal.model}, ${Math.round(proposal.elapsedMs / 1000)} s). Relisez-la avant de l’enregistrer.${proposal.omitted ? ' Certains textes trop longs n’ont pas été lus en entier.' : ''}`);
    },
    onError: error => toast.error(errorMessage(error)),
  });
  const busy = save.isPending || validate.isPending || generate.isPending;

  return (
    <Panel title={section.title} description={section.version === 0 ? 'Pas encore rédigée' : `Version ${section.version}, ${section.updatedBy}, ${section.updatedAt ? moment(section.updatedAt) : ''}${section.status === 'validated' && section.validatedBy ? ` · validée par ${section.validatedBy}` : ''}`}
      actions={<Badge variant={section.status === 'validated' && !changed ? 'default' : 'secondary'}>{changed ? 'Non enregistrée' : statusLabels[section.status] ?? section.status}</Badge>}>
      <div className="space-y-4">
        {server && <div role="alert" className="space-y-2 rounded-lg border border-amber-500/50 p-3 text-sm">
          <p className="font-medium">Cette section a été modifiée par une autre personne pendant votre saisie.</p>
          <p className="max-h-40 overflow-y-auto break-words whitespace-pre-wrap">{server.body || 'Texte vide'}</p>
          <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { void onSaved(); onWorking(undefined); setServer(null); }}>Prendre ce texte et abandonner le mien</Button><Button size="sm" variant="outline" onClick={() => { set({ base: server.version }); setServer(null); }}>Garder mon texte pour le prochain enregistrement</Button></div>
        </div>}
        <div className="space-y-1.5"><Label htmlFor="section-body">Texte</Label><Textarea id="section-body" rows={16} maxLength={20_000} readOnly={!canWrite} value={value.body} onChange={event => set({ body: event.target.value, origin: value.origin === 'generated' ? 'generated' : 'manual' })} placeholder={canWrite ? 'Rédigez la section ou insérez des extraits de vos sources.' : ''} /></div>
        {canWrite && <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={!changed || busy} onClick={() => save.mutate()}><Save aria-hidden="true" />{save.isPending ? 'Enregistrement…' : 'Enregistrer'}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setDialog('sources')}><BookOpen aria-hidden="true" />{memoir.assistant ? 'Sources et assistant' : 'Insérer des sources'}</Button>
          {changed && <Button type="button" variant="ghost" disabled={busy} onClick={() => { onWorking(undefined); setServer(null); }}>Annuler mes modifications</Button>}
        </div>}
        {value.body.trim() && (unverified.length > 0 ? (
          <section aria-label="Affirmations sans source" className="space-y-2 rounded-lg border border-amber-500/50 bg-amber-500/5 p-3 text-sm">
            <p className="flex items-center gap-2 font-medium"><TriangleAlert className="size-4 text-amber-600" aria-hidden="true" />{unverified.length} affirmation{unverified.length > 1 ? 's' : ''} sans source</p>
            <ul className="list-disc space-y-1 pl-5">{unverified.map(item => <li key={item} className="break-words"><mark className="rounded bg-amber-200/70 px-0.5 text-inherit dark:bg-amber-900/60">{item}</mark></li>)}</ul>
            <p className="text-muted-foreground">Vérifiez chaque phrase, citez une source ou retirez-la. À défaut, la personne qui valide devra les accepter.</p>
          </section>
        ) : <p className="text-sm text-emerald-700 dark:text-emerald-400">{onlyTitles ? 'Ce texte ne contient que des titres : aucune affirmation à vérifier.' : 'Chaque phrase est reprise mot pour mot d’une source citée.'}</p>)}
        {value.citations.length > 0 && <section aria-label="Sources citées" className="space-y-2"><h3 className="text-sm font-semibold">Sources citées ({value.citations.length})</h3><ul className="divide-y rounded-lg border text-sm">{value.citations.map(item => (
          <li key={citationKey(item)} className="flex items-start gap-2 p-3"><div className="min-w-0 flex-1"><p className="font-medium break-words">{item.source === 'knowledge' ? item.title || 'Contenu de la bibliothèque' : `Dossier d’appel d’offres, page ${item.page}`}</p><p className="text-muted-foreground line-clamp-2 break-words">{item.quote}</p></div>{canWrite && <Button size="icon" variant="ghost" aria-label="Retirer cette source" onClick={() => set({ citations: value.citations.filter(other => citationKey(other) !== citationKey(item)) })}><X /></Button>}</li>
        ))}</ul></section>}
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {section.version > 0 && <Button type="button" variant="outline" size="sm" onClick={() => setDialog('versions')}><History aria-hidden="true" />Versions</Button>}
          {drafting && can('bid:approve') && section.version > 0 && section.status !== 'validated' && <Button type="button" size="sm" variant="outline" disabled={changed || busy || !section.body.trim()} onClick={() => setDialog('validate')}><BadgeCheck aria-hidden="true" />Valider la section</Button>}
          {changed && section.version > 0 && <p className="text-muted-foreground self-center text-xs">Enregistrez avant de valider.</p>}
        </div>
      </div>
      {dialog === 'sources' && <SourcePicker memoir={memoir} assistant={memoir.assistant} generating={generate.isPending} onClose={() => setDialog(null)} onGenerate={ids => generate.mutate(ids)} onInsert={(texts, citations) => { insert(texts, citations, value.origin); setDialog(null); }} />}
      {dialog === 'versions' && <Versions companyId={companyId} draftId={memoir.draft.id} section={section} canRestore={canWrite} onClose={() => setDialog(null)} onRestore={version => { set({ body: version.body, origin: 'restored' }); setDialog(null); }} />}
      <AlertDialog open={dialog === 'validate'} onOpenChange={open => { if (!open) setDialog(null); }}>
        <AlertDialogContent className="max-h-[90vh] overflow-y-auto">
          <AlertDialogHeader><AlertDialogTitle>Valider « {section.title} » ?</AlertDialogTitle><AlertDialogDescription>{section.unverified.length > 0 ? 'Les phrases suivantes n’ont aucune source. En validant, vous confirmez les avoir vérifiées vous-même.' : `${onlyTitles ? 'Cette section ne contient que des titres.' : 'Chaque phrase de cette section est citée.'} Toute modification ultérieure annulera la validation.`}</AlertDialogDescription></AlertDialogHeader>
          {section.unverified.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">{section.unverified.map(item => <li key={item} className="break-words">{item}</li>)}</ul>}
          <AlertDialogFooter><AlertDialogCancel>Annuler</AlertDialogCancel><AlertDialogAction onClick={() => validate.mutate()}>{section.unverified.length > 0 ? 'Accepter et valider' : 'Valider'}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}

function MemoirWorkspace({ companyId, draftId, onUnsaved }: { companyId: string; draftId: string; onUnsaved: (unsaved: boolean) => void }) {
  const { can } = useCompany();
  const client = useQueryClient();
  const key = ['memoir', companyId, draftId];
  const memoir = useQuery({ queryKey: key, queryFn: ({ signal }) => api<MemoirData>(withQuery('/api/memoir', { companyId, bidDraftId: draftId }), { signal }) });
  const [active, setActive] = useState('understanding');
  const [working, setWorking] = useState<Record<string, Working>>({});
  const unsaved = Object.keys(working).length;
  // Changing section loses nothing: each text is kept in `working`. Leaving the bid does.
  useEffect(() => {
    onUnsaved(unsaved > 0);
    return () => onUnsaved(false);
  }, [unsaved, onUnsaved]);

  if (memoir.isPending) return <LoadingState />;
  if (memoir.isError) return <QueryError error={memoir.error} retry={memoir.refetch} />;
  const { sections, draft } = memoir.data;
  const section = sections.find(item => item.sectionKey === active) ?? sections[0];
  const validated = sections.filter(item => item.status === 'validated').length;
  const update = (value: Working | undefined) => setWorking(current => {
    const next = { ...current };
    if (value) next[section.sectionKey] = value; else delete next[section.sectionKey];
    return next;
  });
  return (
    <div className="space-y-4">
      {draft.stage !== 'drafting' && <p role="status" className="rounded-lg border p-3 text-sm">Cette candidature n’est plus en rédaction : le mémoire est en lecture seule. {workspacePageExists('bids') && <Link className="underline underline-offset-2" href={`${workspaceHref('bids')}/${draft.id}`}>Ouvrir la candidature</Link>}</p>}
      <div className="grid items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <nav aria-label="Sections du mémoire" className="bg-card rounded-lg border p-2">
          <p className="text-muted-foreground px-2 py-1 text-sm">{validated} section{validated > 1 ? 's' : ''} validée{validated > 1 ? 's' : ''} sur {sections.length}</p>
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">{sections.map(item => (
            <li key={item.sectionKey}><button type="button" aria-current={item === section ? 'true' : undefined} onClick={() => setActive(item.sectionKey)} className={cn('hover:bg-muted w-full rounded-md px-2 py-2 text-left text-sm focus-visible:outline-2', item === section && 'bg-muted font-medium')}><span className="block break-words">{item.title}</span><span className="text-muted-foreground block text-xs font-normal">{working[item.sectionKey] ? 'Non enregistrée' : statusLabels[item.status] ?? item.status}{!working[item.sectionKey] && item.unverified.length > 0 && ` · ${item.unverified.length} sans source`}</span></button></li>
          ))}</ul>
        </nav>
        <Editor key={section.sectionKey} companyId={companyId} memoir={memoir.data} section={section} working={working[section.sectionKey]} onWorking={update} onSaved={() => client.invalidateQueries({ queryKey: key })} />
      </div>
      {can('bid:write') && workspacePageExists('proposals') && (unsaved > 0
        ? <p className="text-muted-foreground text-sm">Enregistrez ou annulez vos modifications avant de passer au dossier de candidature.</p>
        : <Button asChild variant="outline"><Link href={withDraft(workspaceHref('proposals'), draft.id)}><FileText aria-hidden="true" />Étape suivante : le dossier de candidature</Link></Button>)}
    </div>
  );
}

export function MemoirEditor({ initialDraftId }: { initialDraftId: string }) {
  const { companyId } = useCompany();
  const [chosen, setChosen] = useState(initialDraftId);
  const [unsaved, setUnsaved] = useState(false);
  useUnsavedGuard(unsaved);
  const drafts = useQuery({ queryKey: ['drafts', companyId], queryFn: ({ signal }) => api<{ id: string; title: string; stage: string }[]>(withQuery('/api/bids/drafts', { companyId }), { signal }) });
  const current = drafts.data?.find(draft => draft.id === chosen)?.id ?? drafts.data?.[0]?.id;
  return (
    <WorkspacePage>
      <PageHeader title="Mémoire technique" description="Rédigez chaque section à partir de vos références approuvées. Toute phrase sans source est signalée." />
      {drafts.isPending ? <LoadingState /> : drafts.isError ? <QueryError error={drafts.error} retry={drafts.refetch} /> : current === undefined ? (
        <EmptyState icon={FolderKanban} title="Aucune candidature">Créez une candidature depuis une opportunité pour rédiger son mémoire.</EmptyState>
      ) : <>
        <div className="max-w-xl space-y-1.5"><Label htmlFor="memoir-draft">Candidature</Label><NativeSelect id="memoir-draft" value={current} onChange={event => { if (unsaved && !confirmLoss()) return; setChosen(event.target.value); rememberDraft(event.target.value); }}>{drafts.data.map(draft => <option key={draft.id} value={draft.id}>{draft.title}</option>)}</NativeSelect></div>
        <MemoirWorkspace key={current} companyId={companyId} draftId={current} onUnsaved={setUnsaved} />
      </>}
    </WorkspacePage>
  );
}
