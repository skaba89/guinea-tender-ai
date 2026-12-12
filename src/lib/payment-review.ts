import type { Prisma, PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { lockBilling, reviewOutcomes } from './payment-reconciliation';

type Tx = Prisma.TransactionClient;
type Decision = { paymentId: string; operator: string; reason: string };

/** A refusal the operator can read and act upon. Nothing was changed. */
export class ReviewError extends Error {}

/** Same day of the month, or its last day when that month is shorter. */
export function addMonths(from: Date, months: number) {
  const target = new Date(from);
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(from.getUTCDate(), lastDay));
  return target;
}

/** Payments waiting for a decision, and events that match no undecided payment. */
export async function listPayments(worker: PrismaClient) {
  const payments = await worker.paymentTransaction.findMany({
    where: { status: { in: ['to_confirm', 'review'] } }, orderBy: { updatedAt: 'asc' },
    include: { invoice: true, company: { select: { legalName: true, subscription: { select: { plan: true, status: true, validUntil: true } } } } },
  });
  const events = await worker.paymentEvent.findMany({ where: { OR: payments.map(({ provider, providerReference }) => ({ provider, providerReference })) }, orderBy: { createdAt: 'asc' } });
  const signals = await worker.paymentEvent.findMany({
    where: { outcome: { in: [...reviewOutcomes] }, id: { notIn: events.map(event => event.id) } }, orderBy: { createdAt: 'desc' }, take: 100,
  });
  return {
    payments: payments.map(payment => ({ ...payment, events: events.filter(event => event.provider === payment.provider && event.providerReference === payment.providerReference) })),
    signals,
  };
}

/** The only place that activates or extends a paid subscription. */
async function extendSubscription(tx: Tx, invoice: { companyId: string; plan: string; months: number }, operator: string, now: Date) {
  const { companyId, plan, months } = invoice;
  const current = await tx.companySubscription.findUnique({ where: { companyId } });
  const running = current?.status === 'active' && current.validUntil > now;
  if (current?.status === 'suspended') throw new ReviewError('The subscription is suspended: settle the suspension first.');
  if (running && current.plan !== plan) throw new ReviewError(`Paid time is left on another plan (${current.plan}): settle the change of plan first.`);
  const validUntil = addMonths(running ? current.validUntil : now, months);
  await tx.companySubscription.upsert({ where: { companyId }, create: { companyId, plan, status: 'active', validUntil }, update: { plan, status: 'active', validUntil } });
  await recordAudit(tx, { companyId, actorId: operator, entityType: 'subscription', entityId: companyId, action: running ? 'subscription.extended' : 'subscription.activated', details: { plan, months, validUntil: validUntil.toISOString() } });
  return validUntil;
}

async function openDecision(tx: Tx, input: Decision, now: Date) {
  const operator = input.operator.trim(), reason = input.reason.trim();
  if (!operator || operator.length > 120) throw new ReviewError('The operator must be named.');
  if (reason.length < 5 || reason.length > 500) throw new ReviewError('A reason of 5 to 500 characters is required.');
  const known = await tx.paymentTransaction.findUnique({ where: { id: input.paymentId }, select: { companyId: true } });
  if (!known) throw new ReviewError('Unknown payment.');
  // Waits for the worker, or for another operator, then reads what they decided.
  await lockBilling(tx, known.companyId, now);
  const payment = await tx.paymentTransaction.findUniqueOrThrow({ where: { id: input.paymentId }, include: { invoice: true } });
  if (!['to_confirm', 'review'].includes(payment.status)) throw new ReviewError(`This payment is not waiting for a decision (${payment.status}).`);
  const events = await tx.paymentEvent.findMany({ where: { provider: payment.provider, providerReference: payment.providerReference } });
  if (events.some(event => event.outcome === 'received')) throw new ReviewError('New events were received for this payment: run the payment worker, then list again.');
  return { payment, events, actorId: `operator:${operator}`, reason };
}

async function settle(tx: Tx, decision: Awaited<ReturnType<typeof openDecision>>, status: 'succeeded' | 'refused') {
  const { payment, actorId, reason } = decision;
  const changed = await tx.paymentTransaction.updateMany({ where: { id: payment.id, status: payment.status }, data: { status } });
  if (changed.count !== 1) throw new ReviewError('This payment has just changed: list again.');
  await recordAudit(tx, {
    companyId: payment.companyId, actorId, entityType: 'payment', entityId: payment.id, action: status === 'succeeded' ? 'payment.confirmed' : 'payment.refused',
    details: { reason, previous: payment.status, provider: payment.provider, invoice: payment.invoice.number, currency: payment.currency, amountMinor: payment.amountMinor.toString() },
  });
}

/** Pays the invoice and extends the subscription, in one transaction. `examined` is required when the events do not agree. */
export function confirmPayment(worker: PrismaClient, input: Decision & { examined?: boolean }, now = new Date()) {
  return worker.$transaction(async tx => {
    const decision = await openDecision(tx, input, now), { payment, events, actorId } = decision;
    if (payment.status === 'review' && !input.examined) throw new ReviewError('The events of this payment do not agree: examine them, then confirm again with --examined.');
    // Without it, the activation would rest on no verified announcement at all.
    if (!events.some(event => event.providerStatus === 'succeeded' && event.currency === payment.currency && event.amountMinor === payment.amountMinor)) throw new ReviewError('No verified event announces this exact payment as successful.');
    // An invoice that expired while its payment was under way is still honoured.
    const paid = await tx.invoice.updateMany({ where: { id: payment.invoiceId, status: { in: ['open', 'expired'] } }, data: { status: 'paid', paidAt: now } });
    if (paid.count !== 1) throw new ReviewError(`The invoice can no longer be paid (${payment.invoice.status}).`);
    await settle(tx, decision, 'succeeded');
    return { validUntil: await extendSubscription(tx, payment.invoice, actorId, now) };
  });
}

/** Leaves the invoice and the subscription as they are. Any refund is made outside the application. */
export function refusePayment(worker: PrismaClient, input: Decision, now = new Date()) {
  return worker.$transaction(async tx => settle(tx, await openDecision(tx, input, now), 'refused'));
}
