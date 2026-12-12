'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Calculator, Plus } from 'lucide-react';
import { CompanyPage, ErrorNote } from '@/components/company-page';
import { FinancialEditor } from '@/components/financial-editor';
import { OfferStatus, type Finance, type Offer } from '@/components/financial-types';
import { TaxRules } from '@/components/tax-rules';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet, errorMessage } from '@/lib/api-client';
import { formatAmount } from '@/lib/financial-calculation';

export function FinancialPage() {
  return (
    <CompanyPage title="Offres financières" description="Bordereau des prix unitaires et devis quantitatif estimatif. Les coûts internes et les marges restent dans l’entreprise : ils n’apparaissent dans aucun fichier exporté.">
      {companyId => <FinanceContent companyId={companyId} />}
    </CompanyPage>
  );
}

function FinanceContent({ companyId }: { companyId: string }) {
  const [finance, setFinance] = useState<Finance | null>(null);
  const [open, setOpen] = useState<{ offer: Offer | null } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/api/finance/offers?companyId=${encodeURIComponent(companyId)}`;

  const load = useCallback(async (signal?: AbortSignal) => {
    try { setFinance(await apiGet(base, signal)); setError(''); }
    catch (reason) { if (!signal?.aborted) setError(errorMessage(reason)); }
  }, [base]);
  useEffect(() => {
    const abort = new AbortController();
    void Promise.resolve().then(() => load(abort.signal));
    return () => abort.abort();
  }, [load]);

  async function openOffer(offerId: string, version?: number) {
    setBusy(true); setError('');
    try { setOpen({ offer: await apiGet<Offer>(`${base}&offerId=${offerId}${version ? `&version=${version}` : ''}`) }); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  }
  async function saved(offerId: string, message: string) {
    setNotice(message);
    await Promise.all([load(), openOffer(offerId)]);
  }

  if (!finance) return error ? <ErrorNote message={error} /> : <div role="status" aria-label="Chargement des offres" className="space-y-3"><Skeleton className="h-20 w-full" /><Skeleton className="h-20 w-full" /></div>;

  if (open) return <>
    <Button variant="ghost" onClick={() => { setOpen(null); setNotice(''); }}><ArrowLeft aria-hidden="true" />Toutes les offres</Button>
    <ErrorNote message={error} />
    <p role="status" className="text-sm text-muted-foreground empty:hidden">{notice}</p>
    <FinancialEditor key={open.offer ? `${open.offer.id}-${open.offer.version}-${open.offer.currentVersion}-${open.offer.status}` : 'new'} companyId={companyId} finance={finance} offer={open.offer} onSaved={saved} onVersion={version => { setNotice(''); void openOffer(open.offer!.id, version); }} />
  </>;

  return <>
    <ErrorNote message={error} />
    <section aria-labelledby="offers-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="offers-title" className="text-lg font-semibold">Offres</h2>
        {finance.canWrite && <Button onClick={() => { setNotice(''); setOpen({ offer: null }); }}><Plus aria-hidden="true" />Nouvelle offre</Button>}
      </div>
      {finance.offers.length === 0 && (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <Calculator className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 font-medium">Aucune offre financière</p>
          <p className="mt-1 text-sm text-muted-foreground">Créez une offre pour produire le BPU et le DQE au format Excel.</p>
        </div>
      )}
      <ul className="space-y-2">
        {finance.offers.map(offer => (
          <li key={offer.id}>
            <button type="button" disabled={busy} onClick={() => { setNotice(''); void openOffer(offer.id); }} className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-left shadow-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60">
              <span className="min-w-0"><span className="block font-medium break-words">{offer.title}</span><span className="text-sm text-muted-foreground">Version {offer.currentVersion} · modifiée le {new Date(offer.updatedAt).toLocaleDateString('fr-FR')}</span></span>
              <span className="flex items-center gap-3"><span className="text-sm font-medium tabular-nums">{offer.grossMinor !== null && formatAmount(offer.grossMinor, offer.currency)}</span><OfferStatus status={offer.status} /></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
    <TaxRules companyId={companyId} finance={finance} onChanged={load} />
  </>;
}
