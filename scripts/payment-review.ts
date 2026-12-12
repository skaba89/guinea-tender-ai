// Operator command: payments are confirmed or refused by a person, never by the web server.
//   WORKER_DATABASE_URL=... bun scripts/payment-review.ts list
//   WORKER_DATABASE_URL=... bun scripts/payment-review.ts confirm --payment ID --operator "A B" --reason "Seen on the provider statement" [--examined]
//   WORKER_DATABASE_URL=... bun scripts/payment-review.ts refuse --payment ID --operator "A B" --reason "Refunded by the provider"
// Run scripts/payment-worker.ts first. --examined confirms a payment whose events do not agree.
// The operator's name is declared, not authenticated: access to this command is the control.
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { confirmPayment, listPayments, refusePayment, ReviewError } from '../src/lib/payment-review';

const usage = 'Usage: payment-review.ts list | confirm | refuse --payment ID --operator NAME --reason TEXT [--examined]';
const { values, positionals } = parseArgs({ allowPositionals: true, options: { payment: { type: 'string' }, operator: { type: 'string' }, reason: { type: 'string' }, examined: { type: 'boolean' } } });
const url = process.env.WORKER_DATABASE_URL;
if (!url) throw new Error('WORKER_DATABASE_URL is required');

const show = (value: unknown) => console.log(JSON.stringify(value, (_key, field) => typeof field === 'bigint' ? field.toString() : field, 2));
const describeEvent = (event: Awaited<ReturnType<typeof listPayments>>['signals'][number]) => ({
  receivedAt: event.createdAt, provider: event.provider, reference: event.providerReference, announces: event.providerStatus, currency: event.currency, amountMinor: event.amountMinor, outcome: event.outcome,
});

const worker = new PrismaClient({ datasourceUrl: url });
try {
  const [command, ...extra] = positionals;
  const decision = { paymentId: values.payment ?? '', operator: values.operator ?? '', reason: values.reason ?? '' };
  if (extra.length) throw new ReviewError(usage);
  if (command === 'list') {
    const { payments, signals } = await listPayments(worker);
    show({
      payments: payments.map(({ id, status, provider, providerReference, currency, amountMinor, invoice, company, events }) => ({
        payment: id, status, company: company.legalName, currentSubscription: company.subscription,
        invoice: { number: invoice.number, plan: invoice.plan, months: invoice.months, status: invoice.status, dueOn: invoice.dueOn },
        provider, reference: providerReference, currency, amountMinor, events: events.map(describeEvent),
      })),
      // Read only: unknown references, and contradictions received after a decision.
      signals: signals.map(describeEvent),
    });
  } else if (command === 'confirm') {
    const { validUntil } = await confirmPayment(worker, { ...decision, examined: values.examined });
    console.log(`Payment confirmed. Subscription valid until ${validUntil.toISOString()}.`);
  } else if (command === 'refuse') {
    await refusePayment(worker, decision);
    console.log('Payment refused. The invoice and the subscription are unchanged.');
  } else throw new ReviewError(usage);
} catch (error) {
  if (!(error instanceof ReviewError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally { await worker.$disconnect(); }
