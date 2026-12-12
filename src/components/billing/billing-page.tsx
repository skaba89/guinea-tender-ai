'use client';

import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ReceiptText } from 'lucide-react';
import { useAction } from '@/components/bids/use-action';
import { useCompany } from '@/components/company-context';
import { CompanyUsagePanel } from '@/components/company-usage-panel';
import { fieldClass, FormError, QueryError } from '@/components/form-parts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { EmptyState, LoadingState, PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import { formatAmount, formatDay, formatInstant, planLabels } from '@/lib/labels';

type Price = { plan: string; months: number; amountMinor: string };
type Invoice = { id: string; number: string; plan: string; months: number; currency: string; amountMinor: string; status: string; dueOn: string; paidAt: string | null; createdAt: string; transactions: { provider: string; providerReference: string; status: string }[] };
type Billing = { prices: { currency: string; paymentDays: number; prices: Price[] } | null; sandbox: boolean; invoices: Invoice[] };

const invoiceLabels: Record<string, string> = { open: 'À régler', received: 'À confirmer', paid: 'Payée', expired: 'Échue', cancelled: 'Annulée' };
/** An invoice whose payment was received is neither to pay nor overdue, even before its confirmation. */
const awaitsDecision = (invoice: Invoice) => invoice.status !== 'paid' && ['to_confirm', 'review'].includes(invoice.transactions[0]?.status);
const statusOf = (invoice: Invoice) => awaitsDecision(invoice) ? 'received' : invoice.status === 'open' && invoice.dueOn < new Date().toISOString().slice(0, 10) ? 'expired' : invoice.status;

export function BillingPage({ userId }: { userId: string }) {
  const { can } = useCompany();
  return (
    <WorkspacePage className="max-w-5xl">
      <PageHeader title="Abonnement" description="Formule en cours, consommation du mois et factures." />
      <CompanyUsagePanel />
      {can('billing:manage') ? <Invoices userId={userId} /> : <p className="text-sm text-muted-foreground">Les factures et le renouvellement sont réservés aux propriétaires de l’entreprise.</p>}
    </WorkspacePage>
  );
}

function Invoices({ userId }: { userId: string }) {
  const { companyId } = useCompany();
  const billing = useQuery({ queryKey: ['billing', userId, companyId], queryFn: ({ signal }) => api<Billing>(`/api/billing?companyId=${encodeURIComponent(companyId)}`, { signal }) });
  if (billing.isPending) return <LoadingState />;
  if (billing.isError) return <QueryError error={billing.error} retry={billing.refetch} />;
  const { prices, sandbox, invoices } = billing.data;

  return (
    <>
      <Panel title="Renouveler ou changer de formule">
        {prices ? <RenewalForm companyId={companyId} prices={prices.prices} currency={prices.currency} sandbox={sandbox} reload={billing.refetch} />
          : <p className="text-sm text-muted-foreground">Les tarifs ne sont pas encore publiés. La souscription et le renouvellement se font auprès de DSIG Consulting.</p>}
      </Panel>
      <Panel title="Factures">
        {invoices.length === 0 ? <EmptyState icon={ReceiptText} title="Aucune facture">Une facture apparaît ici dès qu’un renouvellement est demandé.</EmptyState> : (
          <ul className="divide-y">
            {invoices.map(invoice => (
              <li key={invoice.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-medium">{planLabels[invoice.plan] ?? invoice.plan} · {invoice.months} mois</p>
                  <p className="break-words text-muted-foreground">{invoice.number} · demandée le {formatInstant(invoice.createdAt)}</p>
                  {invoice.transactions[0] && <PaymentState payment={invoice.transactions[0]} />}
                  {sandbox && <SandboxPayment companyId={companyId} invoice={invoice} reload={billing.refetch} />}
                </div>
                <div className="space-y-1 sm:text-right">
                  <p className="font-medium tabular-nums">{formatAmount(invoice.amountMinor, invoice.currency)}</p>
                  <p className="flex items-center gap-2 text-muted-foreground"><Badge variant={statusOf(invoice) === 'open' ? 'default' : 'secondary'}>{invoiceLabels[statusOf(invoice)] ?? invoice.status}</Badge>{invoice.paidAt ? `le ${formatInstant(invoice.paidAt)}` : !awaitsDecision(invoice) && `avant le ${formatDay(invoice.dueOn)}`}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

const paymentLabels: Record<string, string> = {
  initiated: 'Paiement annoncé, pas encore reçu',
  to_confirm: 'Paiement reçu, en attente de confirmation',
  succeeded: 'Paiement confirmé',
  failed: 'Paiement refusé par le fournisseur',
  review: 'Paiement en cours de vérification',
  refused: 'Paiement non retenu après vérification',
};

function PaymentState({ payment }: { payment: Invoice['transactions'][number] }) {
  return <p className="mt-2 break-all text-muted-foreground"><span className="font-medium text-foreground">{paymentLabels[payment.status] ?? payment.status}</span>{payment.provider === 'sandbox' && ' · simulation'} · {payment.providerReference}</p>;
}

/** Shown only on a local installation where the sandbox is enabled. */
function SandboxPayment({ companyId, invoice, reload }: { companyId: string; invoice: Invoice; reload: () => Promise<unknown> }) {
  const { busy, error, run } = useAction(reload);
  const last = invoice.transactions[0]?.status;
  if (statusOf(invoice) !== 'open' || (last && last !== 'failed' && last !== 'refused')) return null;
  return (
    <div className="mt-2 space-y-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api('/api/billing/payments', { method: 'POST', body: { companyId, invoiceId: invoice.id } }))}>Simuler un paiement</Button>
      <FormError message={error} />
    </div>
  );
}

function RenewalForm({ companyId, prices, currency, sandbox, reload }: { companyId: string; prices: Price[]; currency: string; sandbox: boolean; reload: () => Promise<unknown> }) {
  const [choice, setChoice] = useState(0);
  const { busy, error, run } = useAction(reload);

  function submit(event: FormEvent) {
    event.preventDefault();
    const { plan, months } = prices[choice];
    void run(() => api('/api/billing/invoices', { method: 'POST', body: { companyId, plan, months } }));
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64 space-y-1.5">
          <Label htmlFor="billing-plan">Formule et durée</Label>
          <select id="billing-plan" className={fieldClass} value={choice} onChange={event => setChoice(Number(event.target.value))}>
            {prices.map((price, index) => <option key={`${price.plan}-${price.months}`} value={index}>{planLabels[price.plan] ?? price.plan} · {price.months} mois · {formatAmount(price.amountMinor, currency)}</option>)}
          </select>
        </div>
        <Button type="submit" disabled={busy}>Demander la facture</Button>
      </div>
      <p className="text-sm text-muted-foreground">La demande crée une facture. {sandbox ? 'Bac à sable local : le paiement est simulé, aucun argent ne circule.' : 'Aucun paiement en ligne n’est proposé pour le moment : le règlement se fait auprès de DSIG Consulting.'} L’abonnement n’est prolongé qu’une fois le paiement vérifié et confirmé par une personne.</p>
      <FormError message={error} />
    </form>
  );
}
