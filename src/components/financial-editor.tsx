'use client';

import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, FileSpreadsheet, Loader2, Lock, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useCompany } from '@/components/company-context';
import { OfferStatus, type Finance, type Offer } from '@/components/financial-types';
import { NativeSelect } from '@/components/native-select';
import { OfferTemplates } from '@/components/offer-templates';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState, Panel } from '@/components/workspace-ui';
import { api, errorMessage } from '@/lib/api-client';
import { downloadFile } from '@/lib/file-transfer';
import {
  amountToDecimal, calculateMargin, calculateOffer, CalculationError, currencyDecimals, formatAmount, normalizeDecimal,
  parseAmount, parseRate, priceForMargin, QUANTITY_DECIMALS, rateToText, type Currency, type OfferLine,
} from '@/lib/financial-calculation';
import type { TemplateLine } from '@/lib/financial-templates';

// The form keeps what the user typed; it is converted once, below, for both the totals and the request.
type Row = { id: string; reference: string; designation: string; unit: string; quantity: string; price: string; discount: string; cost: string };
const newRow = (): Row => ({ id: crypto.randomUUID(), reference: '', designation: '', unit: '', quantity: '1', price: '', discount: '', cost: '' });
const shown = (minor: string, currency: Currency) => amountToDecimal(minor, currency).replace('.', ',');

function toRows(offer: Offer): Row[] {
  return offer.lines.map(line => ({
    id: line.id, reference: line.reference, designation: line.designation, unit: line.unit, quantity: line.quantity.replace('.', ','),
    price: shown(line.unitPriceMinor, offer.currency), discount: line.discountBasisPoints ? rateToText(line.discountBasisPoints) : '',
    cost: offer.unitCosts[line.id] === undefined ? '' : shown(offer.unitCosts[line.id], offer.currency),
  }));
}

function readRows(rows: Row[], currency: Currency) {
  const unitCosts: Record<string, string> = {}, problems = new Map<string, string>(), lines: OfferLine[] = [];
  for (const row of rows) {
    const quantity = normalizeDecimal(row.quantity, QUANTITY_DECIMALS), unitPriceMinor = parseAmount(row.price, currency), discount = parseRate(row.discount.trim() || '0'), cost = row.cost.trim() ? parseAmount(row.cost, currency) : undefined;
    const problem = !row.designation.trim() ? 'Désignation manquante.' : !row.unit.trim() ? 'Unité manquante.'
      : quantity === null || quantity === '0' ? 'Quantité invalide : nombre positif, six décimales au plus.'
      : !row.price.trim() ? 'Prix unitaire à saisir.'
      : unitPriceMinor === null ? `Prix unitaire invalide${currencyDecimals[currency] ? '' : ` : le ${currency} n’a pas de décimales`}.`
      : discount === null ? 'Remise invalide (0 à 100 %).' : cost === null ? 'Coût interne invalide.' : null;
    if (problem) { problems.set(row.id, problem); continue; }
    lines.push({ id: row.id, reference: row.reference.trim(), designation: row.designation.trim(), unit: row.unit.trim(), quantity: quantity!, unitPriceMinor: unitPriceMinor!, discountBasisPoints: discount! });
    if (typeof cost === 'string') unitCosts[row.id] = cost;
  }
  return { lines, unitCosts, problems };
}

export function FinancialEditor({ companyId, finance, offer, onSaved, onVersion }: {
  companyId: string; finance: Finance; offer: Offer | null;
  onSaved: (offerId: string, message: string) => Promise<void>; onVersion: (version: number) => void;
}) {
  const { can } = useCompany();
  const frozen = offer?.bidDraft != null && offer.bidDraft.stage !== 'drafting';
  const canWrite = can('finance:write') && !frozen, canApprove = can('bid:approve') && !frozen;
  const [title, setTitle] = useState(offer?.title ?? '');
  const [currency, setCurrency] = useState<Currency>(offer?.currency ?? 'GNF');
  const [bidDraftId, setBidDraftId] = useState(offer?.bidDraftId ?? '');
  const [rows, setRows] = useState<Row[]>(() => offer ? toRows(offer) : [newRow()]);
  const [discount, setDiscount] = useState(offer?.discountBasisPoints ? rateToText(offer.discountBasisPoints) : '');
  const [taxRuleIds, setTaxRuleIds] = useState<string[]>(offer?.taxes.map(tax => tax.id) ?? []);
  const [targetMargin, setTargetMargin] = useState('');
  const [dirty, setDirty] = useState(!offer);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const latest = !offer || offer.version === offer.currentVersion;

  useEffect(() => {
    if (!dirty || !offer) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, offer]);

  const usableTaxes = finance.taxRules.filter(rule => rule.validatedAt);
  const retired = (offer?.taxes ?? []).filter(tax => !usableTaxes.some(rule => rule.id === tax.id));
  const result = useMemo(() => {
    const { lines, unitCosts, problems } = readRows(rows, currency), offerDiscount = parseRate(discount.trim() || '0');
    const taxes = [...usableTaxes, ...retired].filter(rule => taxRuleIds.includes(rule.id)).map(({ id, label, rateBasisPoints }) => ({ id, label, rateBasisPoints }));
    if (offerDiscount === null) return { lines, unitCosts, problems, offerDiscount: 0, totals: null, margin: null, message: 'Remise globale invalide (0 à 100 %).' };
    if (problems.size) return { lines, unitCosts, problems, offerDiscount, totals: null, margin: null, message: problems.size === 1 ? 'Une ligne est à compléter.' : `${problems.size} lignes sont à compléter.` };
    try {
      const totals = calculateOffer(lines, offerDiscount, taxes);
      return { lines, unitCosts, problems, offerDiscount, totals, margin: calculateMargin(lines, unitCosts, totals.netMinor), message: '' };
    } catch (reason) {
      return { lines, unitCosts, problems, offerDiscount, totals: null, margin: null, message: reason instanceof CalculationError ? reason.message : 'Calcul impossible.' };
    }
  }, [rows, currency, discount, taxRuleIds, finance.taxRules, offer]);

  const change = (id: string, field: keyof Row, value: string) => { setRows(list => list.map(row => row.id === id ? { ...row, [field]: value } : row)); setDirty(true); };

  function insertTemplate(lines: TemplateLine[]) {
    // A row left untouched by "new offer" makes way for the template.
    const kept = rows.filter(row => row.reference.trim() || row.designation.trim() || row.unit.trim() || row.price.trim() || row.cost.trim());
    if (kept.length + lines.length > 300) return 'Une offre compte 300 lignes au plus.';
    setRows([...kept, ...lines.map(line => ({ ...newRow(), reference: line.reference, designation: line.designation, unit: line.unit, quantity: line.quantity?.replace('.', ',') ?? '' }))]);
    setDirty(true);
    return null;
  }
  function templateLines(withQuantities: boolean): TemplateLine[] | string {
    const lines: TemplateLine[] = [];
    for (const [index, row] of rows.entries()) {
      const quantity = normalizeDecimal(row.quantity, QUANTITY_DECIMALS);
      if (!row.designation.trim() || !row.unit.trim()) return `Ligne ${index + 1} : désignation ou unité manquante.`;
      if (withQuantities && (quantity === null || quantity === '0')) return `Ligne ${index + 1} : quantité invalide.`;
      lines.push({ reference: row.reference.trim(), designation: row.designation.trim(), unit: row.unit.trim(), ...(withQuantities ? { quantity: quantity! } : {}) });
    }
    return lines;
  }

  function applyMargin() {
    const points = parseRate(targetMargin);
    if (points === null || points >= 10000) return setError('Marge visée invalide : de 0 à 99,99 %.');
    if (!Object.keys(result.unitCosts).length) return setError('Renseignez d’abord des coûts internes.');
    try {
      setRows(list => list.map(row => { const cost = parseAmount(row.cost, currency); return cost ? { ...row, price: shown(priceForMargin(cost, points), currency) } : row; }));
      setDirty(true); setError('');
    } catch (reason) { setError(reason instanceof CalculationError ? reason.message : 'Calcul impossible.'); }
  }

  async function run(name: string, work: () => Promise<void>) {
    setBusy(name); setError('');
    try { await work(); } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(''); }
  }
  const save = () => run('save', async () => {
    if (!title.trim()) return setError('Donnez un intitulé à l’offre.');
    const content = { companyId, title: title.trim(), bidDraftId: bidDraftId || null, lines: result.lines, unitCosts: result.unitCosts, discountBasisPoints: result.offerDiscount, taxRuleIds };
    const answer = offer
      ? await api<{ id: string; version: number }>('/api/finance/offers/versions', { method: 'POST', body: { ...content, offerId: offer.id, expectedVersion: offer.currentVersion } })
      : await api<{ id: string; version: number }>('/api/finance/offers', { method: 'POST', body: { ...content, currency } });
    setDirty(false);
    await onSaved(answer.id, `Version ${answer.version} enregistrée.`);
  });
  const exportFile = (kind: 'bpu' | 'dqe') => run(kind, () => downloadFile('/api/finance/offers/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ companyId, offerId: offer!.id, version: offer!.version, kind }) }));
  const setStatus = (action: 'validate' | 'reopen') => run('status', async () => {
    await api('/api/finance/offers', { method: 'PATCH', body: { companyId, offerId: offer!.id, expectedVersion: offer!.version, action } });
    await onSaved(offer!.id, action === 'validate' ? `Version ${offer!.version} validée.` : 'Offre remise en brouillon.');
  });
  const money = (minor: bigint) => formatAmount(minor, currency);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{offer ? offer.title : 'Nouvelle offre'}</h1>
          {offer && <OfferStatus status={latest ? offer.status : 'draft'} />}
          {offer && offer.versions.length > 1 && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">Version
              <NativeSelect className="w-auto" value={offer.version} disabled={busy !== '' || dirty} onChange={event => onVersion(Number(event.target.value))}>
                {offer.versions.map(item => <option key={item.version} value={item.version}>{item.version} — {new Date(item.createdAt).toLocaleDateString('fr-FR')}</option>)}
              </NativeSelect>
            </label>
          )}
        </div>
        {offer && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy !== '' || dirty} onClick={() => exportFile('bpu')}>{busy === 'bpu' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <FileSpreadsheet aria-hidden="true" />}BPU Excel</Button>
            <Button variant="outline" disabled={busy !== '' || dirty} onClick={() => exportFile('dqe')}>{busy === 'dqe' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <FileSpreadsheet aria-hidden="true" />}DQE Excel</Button>
            {canApprove && latest && (offer.status === 'validated'
              ? <Button variant="outline" disabled={busy !== '' || dirty} onClick={() => setStatus('reopen')}><RotateCcw aria-hidden="true" />Remettre en brouillon</Button>
              : <Button variant="outline" disabled={busy !== '' || dirty} onClick={() => setStatus('validate')}><BadgeCheck aria-hidden="true" />Valider l’offre</Button>)}
          </div>
        )}
      </div>
      {offer && dirty && <p className="text-sm text-amber-800">Modifications non enregistrées. Enregistrez une version avant d’exporter ou de valider.</p>}
      {!latest && <p className="rounded-md border bg-muted p-3 text-sm">Vous consultez la version {offer!.version}. L’enregistrer la reprend dans une nouvelle version {offer!.currentVersion + 1}.</p>}

      {frozen && <p className="rounded-md border bg-muted p-3 text-sm">La candidature liée est en revue ou déjà approuvée : cette offre est figée. Renvoyez la candidature en rédaction pour la modifier.</p>}
      <fieldset disabled={busy !== '' || !canWrite} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem_1fr]">
          <div className="space-y-2"><Label htmlFor="offer-title">Intitulé de l’offre</Label><Input id="offer-title" maxLength={300} value={title} onChange={event => { setTitle(event.target.value); setDirty(true); }} /></div>
          <div className="space-y-2"><Label htmlFor="offer-currency">Devise</Label>
            <NativeSelect id="offer-currency" value={currency} disabled={offer !== null} onChange={event => setCurrency(event.target.value as Currency)}>{Object.keys(currencyDecimals).map(code => <option key={code}>{code}</option>)}</NativeSelect>
          </div>
          <div className="space-y-2"><Label htmlFor="offer-bid">Candidature liée (facultatif)</Label>
            <NativeSelect id="offer-bid" value={bidDraftId} onChange={event => { setBidDraftId(event.target.value); setDirty(true); }}><option value="">Aucune</option>{frozen && <option value={offer.bidDraftId!}>{offer.bidDraft!.title}</option>}{finance.bids.map(bid => <option key={bid.id} value={bid.id}>{bid.title}</option>)}</NativeSelect>
          </div>
        </div>

        <section aria-labelledby="lines-title" className="space-y-3">
          <h2 id="lines-title" className="font-semibold">Lignes de prix</h2>
          <ol className="space-y-3">
            {rows.map((row, index) => {
              const total = result.totals?.lines.find(line => line.id === row.id), problem = result.problems.get(row.id);
              const field = (name: Exclude<keyof Row, 'id'>, label: string, className: string, numeric = false) => (
                <div className={`space-y-1 ${className}`}>
                  <Label htmlFor={`${name}-${row.id}`} className="text-xs text-muted-foreground">{label}</Label>
                  <Input id={`${name}-${row.id}`} value={row[name]} inputMode={numeric ? 'decimal' : undefined} maxLength={name === 'designation' ? 500 : name === 'unit' ? 30 : 60} className={numeric ? 'text-right tabular-nums' : ''} onChange={event => change(row.id, name, event.target.value)} />
                </div>
              );
              return (
                <li key={row.id} className="rounded-lg border bg-card p-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-12">
                    {field('reference', `Référence (ligne ${index + 1})`, 'col-span-1 sm:col-span-2')}
                    {field('unit', 'Unité', 'col-span-1 sm:order-3 sm:col-span-2')}
                    {field('designation', 'Désignation', 'col-span-2 sm:order-2 sm:col-span-8')}
                    {field('quantity', 'Quantité', 'sm:order-4 sm:col-span-2', true)}
                    {field('price', `Prix unitaire HT (${currency})`, 'sm:order-5 sm:col-span-3', true)}
                    {field('discount', 'Remise (%)', 'sm:order-6 sm:col-span-2', true)}
                    {field('cost', 'Coût unitaire interne', 'sm:order-7 sm:col-span-3', true)}
                    <div className="col-span-2 flex items-end justify-end sm:order-8">
                      <Button type="button" size="icon" variant="ghost" disabled={rows.length === 1} aria-label={`Supprimer la ligne ${index + 1}`} onClick={() => { setRows(list => list.filter(item => item.id !== row.id)); setDirty(true); }}><Trash2 aria-hidden="true" /></Button>
                    </div>
                  </div>
                  <p className={`mt-3 text-right text-sm tabular-nums ${problem ? 'text-amber-800' : ''}`}>{problem ?? (total && <>Total HT : <strong>{money(total.netMinor)}</strong></>)}</p>
                </li>
              );
            })}
          </ol>
          <Button type="button" variant="outline" disabled={rows.length >= 300} onClick={() => { setRows(list => [...list, newRow()]); setDirty(true); }}><Plus aria-hidden="true" />Ajouter une ligne</Button>
        </section>

        {canWrite && <OfferTemplates companyId={companyId} onInsert={insertTemplate} readLines={templateLines} />}

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Montant de l’offre">
            <div className="space-y-4">
            <div className="max-w-48 space-y-2"><Label htmlFor="offer-discount">Remise globale (%)</Label><Input id="offer-discount" inputMode="decimal" className="text-right" value={discount} onChange={event => { setDiscount(event.target.value); setDirty(true); }} /></div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Taxes appliquées au total HT</legend>
              {usableTaxes.length === 0 && <p className="text-sm text-muted-foreground">Aucune taxe validée. L’offre est calculée hors taxes.</p>}
              {[...usableTaxes, ...retired].map(rule => (
                <label key={rule.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-primary" checked={taxRuleIds.includes(rule.id)} onChange={event => { setTaxRuleIds(list => event.target.checked ? [...list, rule.id] : list.filter(id => id !== rule.id)); setDirty(true); }} />
                  {rule.label} — {rateToText(rule.rateBasisPoints)} %{retired.some(tax => tax.id === rule.id) && ' (désactivée : à retirer avant d’enregistrer)'}
                </label>
              ))}
            </fieldset>
            {result.totals ? (
              <dl className="space-y-1 border-t pt-4 text-sm tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-4">
                {result.totals.discountMinor > BigInt(0) && <><div><dt>Sous-total HT</dt><dd>{money(result.totals.subtotalMinor)}</dd></div><div><dt>Remise globale</dt><dd>− {money(result.totals.discountMinor)}</dd></div></>}
                <div className="font-medium"><dt>Total HT</dt><dd>{money(result.totals.netMinor)}</dd></div>
                {result.totals.taxes.map(tax => <div key={tax.id}><dt>{tax.label} ({rateToText(tax.rateBasisPoints)} %)</dt><dd>{money(tax.amountMinor)}</dd></div>)}
                <div className="pt-2 text-base font-semibold"><dt>{result.totals.taxes.length ? 'Total TTC' : 'Total, sans taxe'}</dt><dd>{money(result.totals.grossMinor)}</dd></div>
              </dl>
            ) : <p role="status" className="border-t pt-4 text-sm text-amber-800">{result.message}</p>}
            </div>
          </Panel>

          <Panel title="Coûts et marge, usage interne" description="Jamais repris dans le BPU ni dans le DQE." actions={<Lock className="mt-1 size-4 text-muted-foreground" aria-hidden="true" />}>
            <div className="space-y-4">
            {result.margin && (result.margin.marginMinor === null
              ? <p className="text-sm">Coût interne manquant sur {result.margin.missing.length} ligne{result.margin.missing.length > 1 ? 's' : ''} : la marge n’est pas calculée.</p>
              : <dl className="space-y-1 text-sm tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-4">
                  <div><dt>Coût total</dt><dd>{money(result.margin.costMinor)}</dd></div>
                  <div className={`font-medium ${result.margin.marginMinor < BigInt(0) ? 'text-red-700' : ''}`}><dt>Marge sur le total HT</dt><dd>{money(result.margin.marginMinor)}{result.margin.marginBasisPoints !== null && ` (${rateToText(result.margin.marginBasisPoints)} %)`}</dd></div>
                </dl>)}
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-40 space-y-2"><Label htmlFor="target-margin">Marge visée (%)</Label><Input id="target-margin" inputMode="decimal" className="text-right" value={targetMargin} onChange={event => setTargetMargin(event.target.value)} /></div>
              <Button type="button" variant="outline" onClick={applyMargin}>Calculer les prix</Button>
            </div>
            <p className="text-xs text-muted-foreground">Remplace le prix des lignes qui ont un coût : prix = coût ÷ (1 − marge), avant remise.</p>
            </div>
          </Panel>
        </div>
      </fieldset>
      {error && <ErrorState message={error} />}
      {canWrite && <div className="flex justify-end"><Button disabled={busy !== '' || !dirty && latest || !result.totals} onClick={save}>{busy === 'save' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}{offer ? 'Enregistrer une nouvelle version' : 'Enregistrer l’offre'}</Button></div>}
    </div>
  );
}
