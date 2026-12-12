import type { PaymentEvent, Prisma, PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { originalEventId } from './payment-intake';

type Tx = Prisma.TransactionClient;
export type Outcome = 'activated' | 'pending' | 'failed' | 'duplicate' | 'unknown_reference' | 'mismatch' | 'contradiction' | 'already_paid' | 'subscription_review';

/** Outcomes a person must look at. Nothing is activated for them. */
export const reviewOutcomes: readonly Outcome[] = ['unknown_reference', 'mismatch', 'contradiction', 'already_paid', 'subscription_review'];
const WORKER = 'payment-worker';

/** Same day of the month, or its last day when that month is shorter. */
export function addMonths(from: Date, months: number) {
  const target = new Date(from);
  target.setUTCDate(1);
  target.setUTCMonth(target.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(from.getUTCDate(), lastDay));
  return target;
}

/** The only place that activates or extends a paid subscription. */
async function extendSubscription(tx: Tx, invoice: { id: string; companyId: string; plan: string; months: number }, now: Date): Promise<Outcome> {
  const { companyId, plan, months } = invoice;
  const current = await tx.companySubscription.findUnique({ where: { companyId } });
  const running = current?.status === 'active' && current.validUntil > now;
  // A suspension, or paid time left on another plan, is settled by a person.
  if (current?.status === 'suspended' || (running && current.plan !== plan)) return 'subscription_review';
  const validUntil = addMonths(running ? current.validUntil : now, months);
  await tx.companySubscription.upsert({ where: { companyId }, create: { companyId, plan, status: 'active', validUntil }, update: { plan, status: 'active', validUntil } });
  await recordAudit(tx, { companyId, actorId: WORKER, entityType: 'subscription', entityId: companyId, action: running ? 'subscription.extended' : 'subscription.activated', details: { plan, months, validUntil: validUntil.toISOString() } });
  return 'activated';
}

async function judge(tx: Tx, event: PaymentEvent, now: Date): Promise<{ outcome: Outcome; companyId: string | null }> {
  const transaction = await tx.paymentTransaction.findUnique({ where: { provider_providerReference: { provider: event.provider, providerReference: event.providerReference } }, include: { invoice: true } });
  const companyId = transaction?.companyId ?? null;
  const firstId = originalEventId(event.eventId);
  if (firstId !== event.eventId) {
    const first = await tx.paymentEvent.findUnique({ where: { provider_eventId: { provider: event.provider, eventId: firstId } } });
    if (first?.fingerprint === event.fingerprint) return { outcome: 'duplicate', companyId };
    if (transaction && transaction.status !== 'succeeded') await tx.paymentTransaction.update({ where: { id: transaction.id }, data: { status: 'review' } });
    return { outcome: 'contradiction', companyId };
  }
  if (!transaction) return { outcome: 'unknown_reference', companyId: null };
  // Already contradicted when its turn comes: neither version is believed.
  const copies = await tx.paymentEvent.findMany({ where: { provider: event.provider, eventId: { startsWith: event.eventId }, fingerprint: { not: event.fingerprint } }, select: { eventId: true } });
  if (copies.some(copy => copy.eventId !== event.eventId && originalEventId(copy.eventId) === event.eventId)) {
    if (transaction.status === 'initiated') await tx.paymentTransaction.update({ where: { id: transaction.id }, data: { status: 'review' } });
    return { outcome: 'contradiction', companyId };
  }

  const { invoice } = transaction;
  const settle = (status: string) => tx.paymentTransaction.update({ where: { id: transaction.id }, data: { status } });
  const matches = [transaction, invoice].every(expected => expected.currency === event.currency && expected.amountMinor === event.amountMinor);
  if (!matches) {
    if (transaction.status === 'initiated') await settle('review');
    return { outcome: 'mismatch', companyId };
  }
  if (event.providerStatus === 'pending') return { outcome: 'pending', companyId };
  if (transaction.status === event.providerStatus) return { outcome: 'duplicate', companyId };
  // Success after failure, failure after success, or a payment already under review.
  if (transaction.status !== 'initiated') return { outcome: 'contradiction', companyId };
  if (event.providerStatus === 'failed') { await settle('failed'); return { outcome: 'failed', companyId }; }

  // An invoice that expired while its payment was under way is still honoured.
  const paid = await tx.invoice.updateMany({ where: { id: invoice.id, status: { in: ['open', 'expired'] } }, data: { status: 'paid', paidAt: now } });
  await settle('succeeded');
  if (paid.count !== 1) return { outcome: 'already_paid', companyId };
  return { outcome: await extendSubscription(tx, invoice, now), companyId };
}

/** Handles each received event once. Two workers may run at the same time. */
export async function reconcilePayments(worker: PrismaClient, now = new Date(), limit = 500) {
  const outcomes: Partial<Record<Outcome, number>> = {};
  const events = await worker.paymentEvent.findMany({ where: { outcome: 'received', processedAt: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: limit, select: { id: true } });
  for (const { id } of events) {
    const outcome = await worker.$transaction(async tx => {
      const claimed = await tx.paymentEvent.updateMany({ where: { id, outcome: 'received', processedAt: null }, data: { processedAt: now } });
      if (claimed.count !== 1) return null;
      const event = await tx.paymentEvent.findUniqueOrThrow({ where: { id } });
      const known = await tx.paymentTransaction.findUnique({ where: { provider_providerReference: { provider: event.provider, providerReference: event.providerReference } }, select: { companyId: true } });
      // Events of one company are judged one after the other: they all wait on its oldest
      // invoice, since a first subscription has no row to lock yet.
      if (known) {
        const oldest = await tx.invoice.findFirstOrThrow({ where: { companyId: known.companyId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true } });
        await tx.invoice.update({ where: { id: oldest.id }, data: { updatedAt: now } });
      }
      const verdict = await judge(tx, event, now);
      await tx.paymentEvent.update({ where: { id }, data: { outcome: verdict.outcome, companyId: verdict.companyId } });
      if (verdict.companyId && verdict.outcome !== 'duplicate' && verdict.outcome !== 'pending') {
        await recordAudit(tx, { companyId: verdict.companyId, actorId: WORKER, entityType: 'payment_event', entityId: id, action: `payment.${verdict.outcome}`, details: { provider: event.provider, currency: event.currency, amountMinor: event.amountMinor.toString() } });
      }
      return verdict.outcome;
    });
    if (outcome) outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
  }
  return outcomes;
}

/** Closes what time has ended: unpaid invoices and subscriptions past their last day. */
export async function expireBilling(worker: PrismaClient, now = new Date()) {
  const invoices = await worker.invoice.updateMany({ where: { status: 'open', dueOn: { lt: now.toISOString().slice(0, 10) } }, data: { status: 'expired' } });
  let subscriptions = 0;
  for (const { companyId } of await worker.companySubscription.findMany({ where: { status: { in: ['active', 'trial'] }, validUntil: { lte: now } } })) {
    subscriptions += await worker.$transaction(async tx => {
      const closed = await tx.companySubscription.updateMany({ where: { companyId, status: { in: ['active', 'trial'] }, validUntil: { lte: now } }, data: { status: 'expired' } });
      if (closed.count) await recordAudit(tx, { companyId, actorId: WORKER, entityType: 'subscription', entityId: companyId, action: 'subscription.expired' });
      return closed.count;
    });
  }
  return { invoices: invoices.count, subscriptions };
}
