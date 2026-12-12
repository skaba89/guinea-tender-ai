'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, ChevronDown, ExternalLink, FolderPlus, Mail, MailOpen, Search, Star, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useCompany } from '@/components/company-context';
import { NativeSelect } from '@/components/native-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ErrorState, LoadingState, PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { ApiError, errorText, fetchJson, withQuery } from '@/lib/fetch-json';
import { cn } from '@/lib/utils';
import { workspaceHref, workspacePageExists } from '@/lib/workspace-navigation';

type Status = 'open' | 'closed' | 'cancelled' | 'unknown';
type Item = {
  observationId: string; identity: string; status: Status; title: string; externalReference: string; issuer: string; country: string;
  publishedAt: string | null; deadlineAt: string | null; noticeType: string | null; category: string | null;
  favorite: boolean; read: boolean; score: number | null; matchedTerms: string[];
};
type Freshness = {
  sources: { sourceId: string; name: string; homepage: string; note: string; authorized: boolean; lastSeenAt: string | null; status: string }[];
  lastRun: { status: string; finishedAt: string | null } | null;
};
type Listing = { items: Item[]; total: number; page: number; pageSize: number; truncated: boolean; homeCountry: string; facets: { countries: string[]; noticeTypes: string[] }; freshness: Freshness };
type Change = { field: string; before: string | null; after: string | null };
type Detail = {
  observationId: string; identity: string; status: Status; favorite: boolean; read: boolean;
  observation: { title: string; externalReference: string; issuer: string; sourceUrl: string; country: string; fetchedAt: string; publishedAt: string | null; deadlineAt: string | null; details?: { noticeType?: string; category?: string; method?: string; projectId?: string; sectors?: string[]; deadlinePrecision?: string; absentFromSource?: boolean } };
  versions: { observationId: string; fingerprint: string; firstSeenAt: string; lastSeenAt: string; current: boolean; changes: Change[] }[];
  similar: { identity: string; externalReference: string; status: Status; publishedAt: string | null; noticeType: string | null }[];
  drafts: { id: string; title: string; stage: string }[];
};

const statusLabels: Record<Status, string> = { open: 'Ouvert', closed: 'Clos', cancelled: 'Annulé', unknown: 'Statut à vérifier' };
// The publisher's vocabulary is English; unknown values are shown as received.
const typeLabels: Record<string, string> = {
  'Contract Award': 'Attribution de marché', 'Request for Expression of Interest': 'Manifestation d’intérêt', 'Invitation for Bids': 'Appel d’offres',
  'Invitation for Prequalification': 'Préqualification', 'General Procurement Notice': 'Avis général de passation', 'Request for Proposals': 'Demande de propositions',
  Works: 'Travaux', Goods: 'Fournitures', 'Consultant Services': 'Services de consultants', 'Non-consulting Services': 'Autres services',
};
const translate = (value: string | null | undefined) => value ? typeLabels[value] ?? value : null;
const countryNames = new Intl.DisplayNames(['fr'], { type: 'region' });
const fieldLabels: Record<string, string> = { title: 'Intitulé', status: 'Statut', publishedAt: 'Publication', deadlineAt: 'Date limite', noticeType: 'Type', category: 'Catégorie', method: 'Méthode', projectId: 'Projet', absentFromSource: 'Absent de la source' };
const day = (value: string | null) => value ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value)) : 'Non précisée';
const moment = (value: string | null) => value ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'jamais';
const changeValue = (change: Change, value: string | null) => value === null ? 'non renseigné' : change.field === 'status' ? statusLabels[value as Status] ?? value : change.field.endsWith('At') ? day(value) : translate(value);

function StatusBadge({ status }: { status: Status }) {
  return <Badge variant={status === 'open' ? 'default' : status === 'cancelled' ? 'destructive' : 'secondary'}>{statusLabels[status]}</Badge>;
}

function remaining(deadlineAt: string | null, status: Status) {
  if (!deadlineAt || status !== 'open') return null;
  const days = Math.floor((Date.parse(deadlineAt) - Date.now()) / 86_400_000);
  return days <= 0 ? 'dernier jour' : `${days} jour${days > 1 ? 's' : ''} restant${days > 1 ? 's' : ''}`;
}

const freshnessText: Record<string, string> = { fresh: 'À jour', stale: 'Collecte en retard', missing: 'Jamais collectée', invalid: 'Date de collecte incohérente' };

function Sources({ freshness }: { freshness: Freshness }) {
  const active = freshness.sources.filter(source => source.authorized);
  const troubled = active.some(source => source.status !== 'fresh') || (freshness.lastRun !== null && freshness.lastRun.status !== 'collected');
  return (
    <details className="bg-card group rounded-xl border text-sm">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 rounded-xl p-4 focus-visible:outline-2">
        {troubled ? <TriangleAlert className="size-4 text-amber-600" aria-hidden="true" /> : <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />}
        <span className="font-medium">Sources</span>
        <span className="text-muted-foreground">{active.map(source => `${source.name} : ${freshnessText[source.status] ?? source.status}, ${moment(source.lastSeenAt)}`).join(' · ')}</span>
        <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 border-t p-4">
        {freshness.lastRun && freshness.lastRun.status !== 'collected' && <p className="text-amber-700">La dernière collecte n’est pas complète ({moment(freshness.lastRun.finishedAt)}). Des avis récents peuvent manquer.</p>}
        <ul className="space-y-3">
          {freshness.sources.map(source => (
            <li key={source.sourceId} className="space-y-0.5">
              <p className="flex flex-wrap items-center gap-2"><a href={source.homepage} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">{source.name}</a><Badge variant={source.authorized ? 'default' : 'outline'}>{source.authorized ? 'Collectée' : 'Non collectée'}</Badge></p>
              <p className="text-muted-foreground">{source.note}</p>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">Les marchés publiés ailleurs (presse, portails nationaux) ne figurent pas dans cette liste.</p>
      </div>
    </details>
  );
}

const emptyFilter = { query: '', status: 'open', country: '', noticeType: '', withinDays: '', mark: 'all', sort: 'home' };

function Explorer({ companyId }: { companyId: string }) {
  const client = useQueryClient();
  const [filter, setFilter] = useState(emptyFilter);
  const [typed, setTyped] = useState('');
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState<string | null>(null);
  useEffect(() => { const timer = setTimeout(() => { setFilter(current => ({ ...current, query: typed.trim() })); setPage(1); }, 300); return () => clearTimeout(timer); }, [typed]);
  const change = (patch: Partial<typeof emptyFilter>) => { setFilter(current => ({ ...current, ...patch })); setPage(1); };

  const listing = useQuery({ queryKey: ['notices', companyId, filter, page], queryFn: ({ signal }) => fetchJson<Listing>(withQuery('/api/opportunities', { companyId, ...filter, page }), { signal }), placeholderData: keepPreviousData });
  const mark = useMutation({
    mutationFn: (input: { identity: string; favorite?: boolean; read?: boolean }) => fetchJson('/api/opportunities/marks', { method: 'POST', body: { companyId, ...input } }),
    onSuccess: () => { client.invalidateQueries({ queryKey: ['notices', companyId] }); client.invalidateQueries({ queryKey: ['opportunity', companyId] }); },
    onError: error => toast.error(errorText(error)),
  });
  function open(item: { identity: string; read?: boolean }) {
    setOpened(item.identity);
    if (item.read === false) mark.mutate({ identity: item.identity, read: true });
  }

  const data = listing.data, homeCountry = data?.homeCountry;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className="space-y-4">
      {data && <Sources freshness={data.freshness} />}
      <Card>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="notice-query">Rechercher</Label><div className="relative"><Search className="text-muted-foreground absolute top-2.5 left-3 size-4" aria-hidden="true" /><Input id="notice-query" className="pl-9" maxLength={200} value={typed} onChange={event => setTyped(event.target.value)} placeholder="Objet, référence, projet, secteur" /></div></div>
          <div className="space-y-1"><Label htmlFor="notice-status">Statut</Label><NativeSelect id="notice-status" value={filter.status} onChange={event => change({ status: event.target.value })}><option value="open">Ouverts</option><option value="all">Tous</option><option value="closed">Clos</option><option value="cancelled">Annulés</option><option value="unknown">À vérifier</option></NativeSelect></div>
          <div className="space-y-1"><Label htmlFor="notice-type">Type d’avis</Label><NativeSelect id="notice-type" value={filter.noticeType} onChange={event => change({ noticeType: event.target.value })}><option value="">Tous</option>{data?.facets.noticeTypes.map(type => <option key={type} value={type}>{translate(type)}</option>)}</NativeSelect></div>
          <div className="space-y-1"><Label htmlFor="notice-country">Pays</Label><NativeSelect id="notice-country" value={filter.country} onChange={event => change({ country: event.target.value })}><option value="">Tous</option>{data?.facets.countries.map(code => <option key={code} value={code}>{countryNames.of(code) ?? code}</option>)}</NativeSelect></div>
          <div className="space-y-1"><Label htmlFor="notice-deadline">Échéance</Label><NativeSelect id="notice-deadline" value={filter.withinDays} onChange={event => change({ withinDays: event.target.value })}><option value="">Toutes</option><option value="7">Sous 7 jours</option><option value="15">Sous 15 jours</option><option value="30">Sous 30 jours</option></NativeSelect></div>
          <div className="space-y-1"><Label htmlFor="notice-mark">Mon suivi</Label><NativeSelect id="notice-mark" value={filter.mark} onChange={event => change({ mark: event.target.value })}><option value="all">Tous</option><option value="favorite">Mes favoris</option><option value="unread">Non lus</option></NativeSelect></div>
          <div className="space-y-1"><Label htmlFor="notice-sort">Trier par</Label><NativeSelect id="notice-sort" value={filter.sort} onChange={event => change({ sort: event.target.value })}><option value="home">{homeCountry ? `${countryNames.of(homeCountry) ?? homeCountry} d’abord, puis date limite` : 'Date limite'}</option><option value="deadline">Date limite</option><option value="published">Publication</option><option value="relevance">Proximité avec le profil</option></NativeSelect></div>
        </CardContent>
      </Card>

      {listing.isPending ? <LoadingState /> : listing.isError ? <ErrorState message={errorText(listing.error)} onRetry={() => void listing.refetch()} /> : data && (
        <section aria-label="Résultats" className="space-y-3">
          <p role="status" className="text-muted-foreground text-sm">{data.total} avis{data.truncated && ' — seuls les avis vus le plus récemment sont proposés'}</p>
          {data.total === 0 && <Card><CardContent className="space-y-3 text-sm"><p>Aucun avis ne correspond à ces critères.</p>{filter.status !== 'all' && <Button variant="outline" size="sm" onClick={() => change({ status: 'all' })}>Inclure les avis clos</Button>}</CardContent></Card>}
          <ul className={cn('space-y-3', listing.isPlaceholderData && 'opacity-60')}>
            {data.items.map(item => (
              <li key={item.identity} className="bg-card flex gap-2 rounded-xl border p-4 shadow-xs">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2"><StatusBadge status={item.status} />{item.noticeType && <Badge variant="outline">{translate(item.noticeType)}</Badge>}{item.category && <Badge variant="outline">{translate(item.category)}</Badge>}{!item.read && <span className="text-primary text-xs font-medium">Non lu</span>}</div>
                  <button type="button" onClick={() => open(item)} className={cn('block text-left break-words hover:underline focus-visible:outline-2', item.read ? 'font-medium' : 'font-semibold')}>{item.title}</button>
                  <p className="text-muted-foreground text-sm">{countryNames.of(item.country) ?? item.country} · {item.issuer} · {item.externalReference} · publié le {day(item.publishedAt)}</p>
                  {item.deadlineAt && <p className="flex items-center gap-1.5 text-sm"><CalendarClock className="size-4" aria-hidden="true" />Date limite : {day(item.deadlineAt)}{remaining(item.deadlineAt, item.status) && <strong>({remaining(item.deadlineAt, item.status)})</strong>}</p>}
                  {item.matchedTerms.length > 0 && <p className="text-muted-foreground text-xs">Mots communs avec votre profil : {item.matchedTerms.join(', ')}</p>}
                </div>
                <div className="flex flex-col gap-1">
                  <Button type="button" variant="ghost" size="icon" aria-pressed={item.favorite} aria-label={item.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} disabled={mark.isPending} onClick={() => mark.mutate({ identity: item.identity, favorite: !item.favorite })}><Star className={cn(item.favorite && 'fill-current text-amber-500')} /></Button>
                  <Button type="button" variant="ghost" size="icon" aria-label={item.read ? 'Marquer comme non lu' : 'Marquer comme lu'} disabled={mark.isPending} onClick={() => mark.mutate({ identity: item.identity, read: !item.read })}>{item.read ? <MailOpen /> : <Mail />}</Button>
                </div>
              </li>
            ))}
          </ul>
          {pages > 1 && <nav aria-label="Pagination" className="flex items-center justify-between gap-3 text-sm"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédents</Button><span>Page {page} sur {pages}</span><Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Suivants</Button></nav>}
        </section>
      )}
      <NoticeSheet companyId={companyId} identity={opened} onOpen={open} onClose={() => setOpened(null)} />
    </div>
  );
}

function NoticeSheet({ companyId, identity, onOpen, onClose }: { companyId: string; identity: string | null; onOpen: (item: { identity: string }) => void; onClose: () => void }) {
  const client = useQueryClient();
  const { can } = useCompany();
  const detail = useQuery({ queryKey: ['opportunity', companyId, identity], enabled: identity !== null, queryFn: ({ signal }) => fetchJson<Detail>(withQuery('/api/opportunities/detail', { companyId, identity: identity ?? '' }), { signal }) });
  const create = useMutation({
    mutationFn: (notice: Detail) => fetchJson<{ id: string }>('/api/bids/drafts', { method: 'POST', body: { companyId, title: notice.observation.title.slice(0, 500), observationId: notice.observationId } }),
    onSuccess: () => { toast.success('Candidature créée.'); for (const queryKey of [['opportunity', companyId, identity], ['drafts', companyId], ['cockpit', companyId]]) void client.invalidateQueries({ queryKey }); },
    onError: error => toast.error(error instanceof ApiError && error.status === 409 ? 'Cet avis n’est plus ouvert ou vient d’être modifié. Actualisez la page.' : errorText(error)),
  });
  const notice = detail.data, details = notice?.observation.details;
  return (
    <Sheet open={identity !== null} onOpenChange={value => { if (!value) onClose(); }}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="pr-12"><SheetTitle className="leading-snug break-words">{notice?.observation.title ?? 'Avis'}</SheetTitle><SheetDescription>{notice ? `${notice.observation.externalReference} · ${notice.observation.issuer}` : 'Détail de l’avis'}</SheetDescription></SheetHeader>
        <div className="space-y-6 p-4 pt-0 text-sm">
          {detail.isPending ? <LoadingState /> : detail.isError ? <ErrorState message={errorText(detail.error)} onRetry={() => void detail.refetch()} /> : notice && <>
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={notice.status} />{details?.absentFromSource && <Badge variant="destructive">N’est plus publié par la source</Badge>}</div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              {([
                ['Type', translate(details?.noticeType)], ['Catégorie', translate(details?.category)], ['Méthode', details?.method], ['Pays', countryNames.of(notice.observation.country)],
                ['Projet', details?.projectId], ['Secteurs', details?.sectors?.join(', ')], ['Publication', day(notice.observation.publishedAt)],
                ['Date limite', day(notice.observation.deadlineAt) + (details?.deadlinePrecision === 'day' ? ' — heure non fournie, à vérifier dans l’avis' : '')], ['Dernière vérification', moment(notice.observation.fetchedAt)],
              ] as [string, string | null | undefined][]).filter(([, value]) => value).map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}
            </dl>
            <p className="text-muted-foreground">L’acheteur, les conditions et les pièces du dossier figurent dans l’avis d’origine, qui fait foi.</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline"><a href={notice.observation.sourceUrl} target="_blank" rel="noreferrer">Ouvrir l’avis d’origine <ExternalLink aria-hidden="true" /></a></Button>
              {notice.status === 'open' && can('bid:write') && <Button disabled={create.isPending} variant={notice.drafts.length > 0 ? 'outline' : 'default'} onClick={() => create.mutate(notice)}><FolderPlus aria-hidden="true" />{create.isPending ? 'Création…' : notice.drafts.length > 0 ? 'Créer une autre candidature' : 'Créer une candidature'}</Button>}
            </div>
            {notice.drafts.length > 0 && <section className="space-y-2"><h3 className="font-semibold">Vos candidatures sur cet avis</h3><ul className="space-y-1">{notice.drafts.map(draft => <li key={draft.id}>{workspacePageExists('bids') ? <Link className="underline underline-offset-2" href={`${workspaceHref('bids')}/${draft.id}`}>{draft.title}</Link> : draft.title}</li>)}</ul></section>}
            {notice.similar.length > 0 && <section className="space-y-2"><h3 className="font-semibold">Avis au même intitulé</h3><p className="text-muted-foreground">Possibles republications ou lots : à comparer avant de répondre.</p><ul className="space-y-1">{notice.similar.map(item => <li key={item.identity}><button type="button" className="text-left underline underline-offset-2" onClick={() => onOpen(item)}>{item.externalReference}</button> — {translate(item.noticeType)}, {statusLabels[item.status].toLowerCase()}, {day(item.publishedAt)}</li>)}</ul></section>}
            <section className="space-y-2"><h3 className="font-semibold">Historique des versions collectées</h3>
              <ol className="space-y-3 border-l pl-4">{notice.versions.map(version => (
                <li key={version.observationId} className="space-y-1">
                  <p className="font-medium">{moment(version.firstSeenAt)}{version.current && <span className="text-muted-foreground font-normal"> — version actuelle</span>}</p>
                  {version.changes.length === 0 ? <p className="text-muted-foreground">Première version collectée</p> : <ul className="space-y-0.5">{version.changes.map(item => <li key={item.field} className="break-words">{fieldLabels[item.field] ?? item.field} : <s className="text-muted-foreground">{changeValue(item, item.before)}</s> → {changeValue(item, item.after)}</li>)}</ul>}
                  <p className="text-muted-foreground text-xs">Vue pour la dernière fois le {moment(version.lastSeenAt)} · empreinte {version.fingerprint.slice(0, 12)}</p>
                </li>
              ))}</ol>
            </section>
          </>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function OpportunityExplorer() {
  const { companyId } = useCompany();
  return (
    <WorkspacePage>
      <PageHeader title="Opportunités" description="Avis de marchés publics collectés auprès de sources autorisées. L’ordre proposé aide à la découverte ; il ne dit rien de votre éligibilité." />
      <Explorer companyId={companyId} />
    </WorkspacePage>
  );
}
