'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Calculator, Plus } from 'lucide-react';
import { useCompany } from '@/components/company-context';
import { FinancialEditor } from '@/components/financial-editor';
import { OfferStatus, type Finance, type Offer } from '@/components/financial-types';
import { TaxRules } from '@/components/tax-rules';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState, PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { apiGet, errorMessage } from '@/lib/api-client';
import { formatAmount } from '@/lib/financial-calculation';

export function FinancialPage() {
  const { companyId, can } = useCompany();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<{ offer: Offer | null } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/api/finance/offers?companyId=${encodeURIComponent(companyId)}`;
  const query = useQuery({ queryKey: ['finance', companyId], enabled: can('finance:read'), queryFn: ({ signal }) => apiGet<Finance>(base, signal) });
  const finance = query.data, reload = () => queryClient.invalidateQueries({ queryKey: ['finance', companyId] });

  async function openOffer(offerId: string, version?: number) {
    setBusy(true); setError('');
    try { setOpen({ offer: await apiGet<Offer>(`${base}&offerId=${offerId}${version ? `&version=${version}` : ''}`) }); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  async function saved(offerId: string, message: string) {
    setNotice(message);
    await Promise.all([reload(), openOffer(offerId)]);
  }

  if (!can('finance:read')) return (
    <WorkspacePage><PageHeader title="Offres financières" /><EmptyState icon={Calculator} title="Accès réservé">Votre rôle ne donne pas accès aux offres ni aux coûts internes.</EmptyState></WorkspacePage>
  );
  const messages = <>
    {error && <ErrorState message={error} />}
    <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
  </>;

  if (open && finance) return (
    <WorkspacePage>
      <Button variant="ghost" size="sm" onClick={() => { setOpen(null); setNotice(''); }}><ArrowLeft aria-hidden="true" />Toutes les offres</Button>
      {messages}
      <FinancialEditor key={open.offer ? `${open.offer.id}-${open.offer.version}-${open.offer.currentVersion}-${open.offer.status}` : 'new'} companyId={companyId} finance={finance} offer={open.offer} onSaved={saved} onVersion={version => { setNotice(''); void openOffer(open.offer!.id, version); }} />
    </WorkspacePage>
  );

  return (
    <WorkspacePage>
      <PageHeader title="Offres financières" description="Bordereau des prix unitaires (BPU) et devis quantitatif estimatif (DQE). Les coûts internes et les marges restent dans l’entreprise : aucun fichier exporté ne les contient."
        actions={finance && can('finance:write') && <Button onClick={() => { setNotice(''); setOpen({ offer: null }); }}><Plus aria-hidden="true" />Nouvelle offre</Button>} />
      {messages}
      {query.isPending && <LoadingState label="Chargement des offres…" />}
      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}
      {finance?.offers.length === 0 && <EmptyState icon={Calculator} title="Aucune offre financière">Créez une offre pour produire le BPU et le DQE au format Excel.</EmptyState>}
      <ul className="space-y-2">
        {finance?.offers.map(offer => (
          <li key={offer.id}>
            <button type="button" disabled={busy} onClick={() => { setNotice(''); void openOffer(offer.id); }} className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60">
              <span className="min-w-0"><span className="block font-medium break-words">{offer.title}</span><span className="text-sm text-muted-foreground">Version {offer.currentVersion} · modifiée le {new Date(offer.updatedAt).toLocaleDateString('fr-FR')}</span></span>
              <span className="flex items-center gap-3"><span className="text-sm font-medium tabular-nums">{offer.grossMinor !== null && formatAmount(offer.grossMinor, offer.currency)}</span><OfferStatus status={offer.status} /></span>
            </button>
          </li>
        ))}
      </ul>
      {finance && <TaxRules companyId={companyId} taxRules={finance.taxRules} onChanged={reload} />}
    </WorkspacePage>
  );
}
