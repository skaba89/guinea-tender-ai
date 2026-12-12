import type { PaymentEvent, Prisma, PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { originalEventId } from './payment-intake';

type Tx = Prisma.TransactionClient;
export type Outcome = 'to_confirm' | 'pending' | 'failed' | 'duplicate' | 'unknown_reference' | 'mismatch' | 'contradiction' | 'already_paid';

/** Outcomes that do not add up: a person must find out why before deciding. */
export const reviewOutcomes: readonly Outcome[] = ['unknown_reference', 'mismatch', 'contradiction', 'already_paid'];
const WORKER = 'payment-worker';
/** Payments nobody has settled yet: any doubt puts them under review. */
const undecided = ['initiated', 'to_confirm', 'failed'];

/**
 * Serialises what concerns one company's billing: everyone waits on its oldest
 * invoice, since a first subscription has no row to lock yet.
 */
export async function lockBilling(tx: Tx, companyId: string, now: Date) {
  const oldest = await tx.invoice.findFirstOrThrow({ where: { companyId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true } });
  await tx.invoice.update({ where: { id: oldest.id }, data: { updatedAt: now } });
}

const putUnderReview = (tx: Tx, provider: string, providerReference: string) =>
  tx.paymentTransaction.updateMany({ where: { provider, providerReference, status: { in: undecided } }, data: { status: 'review' } });

/** Compares an event with what was announced. It never pays an invoice nor touches a subscription. */
async function judge(tx: Tx, event: PaymentEvent): Promise<{ outcome: Outcome; companyId: string | null }> {
  const transaction = await tx.paymentTransaction.findUnique({ where: { provider_providerReference: { provider: event.provider, providerReference: event.providerReference } }, include: { invoice: true } });
  const companyId = transaction?.companyId ?? null;
  const doubt = async (outcome: Outcome) => { await putUnderReview(tx, event.provider, event.providerReference); return { outcome, companyId }; };

  const firstId = originalEventId(event.eventId);
  if (firstId !== event.eventId) {
    const first = await tx.paymentEvent.findUnique({ where: { provider_eventId: { provider: event.provider, eventId: firstId } } });
    if (first?.fingerprint === event.fingerprint) return { outcome: 'duplicate', companyId };
    // The first version may have named another payment: it is no longer believed either.
    if (first) await putUnderReview(tx, first.provider, first.providerReference);
    return doubt('contradiction');
  }
  if (!transaction) return { outcome: 'unknown_reference', companyId: null };
  // Already contradicted when its turn comes: neither version is believed.
  const copies = await tx.paymentEvent.findMany({ where: { provider: event.provider, eventId: { startsWith: event.eventId }, fingerprint: { not: event.fingerprint } }, select: { eventId: true } });
  if (copies.some(copy => copy.eventId !== event.eventId && originalEventId(copy.eventId) === event.eventId)) return doubt('contradiction');

  const matches = [transaction, transaction.invoice].every(expected => expected.currency === event.currency && expected.amountMinor === event.amountMinor);
  if (!matches) return doubt('mismatch');
  if (event.providerStatus === 'pending') return { outcome: 'pending', companyId };
  const announced = transaction.status === 'to_confirm' ? 'succeeded' : transaction.status;
  if (announced === event.providerStatus) return { outcome: 'duplicate', companyId };
  // Success after failure, failure after success, or a payment already under review.
  if (transaction.status !== 'initiated') return doubt('contradiction');
  if (event.providerStatus === 'succeeded' && transaction.invoice.status === 'paid') return doubt('already_paid');

  const outcome = event.providerStatus === 'failed' ? 'failed' : 'to_confirm';
  await tx.paymentTransaction.update({ where: { id: transaction.id }, data: { status: outcome } });
  return { outcome, companyId };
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
      if (known) await lockBilling(tx, known.companyId, now);
      const verdict = await judge(tx, event);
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
