import { Prisma, type PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { fingerprintOf, type PaymentProvider, type ProviderEvent } from './payment-provider';
import { HttpError } from './tenant-route';
import { withTenant } from './tenant-scope';

/** Announces a payment for an open invoice. The amount is the invoice's, never the caller's. */
export function startPayment(db: PrismaClient, userId: string, input: { companyId: string; invoiceId: string }, provider: PaymentProvider, now = new Date()) {
  const { companyId, invoiceId } = input;
  return withTenant(db, userId, companyId, 'billing:manage', async tx => {
    // One request at a time per company, so a double click cannot start two payments.
    await tx.company.update({ where: { id: companyId }, data: { updatedAt: now } });
    const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, companyId }, include: { transactions: { where: { status: { in: ['initiated', 'to_confirm', 'review', 'succeeded'] } } } } });
    if (!invoice) throw new HttpError(404, 'Facture introuvable.');
    if (invoice.status !== 'open' || invoice.dueOn < now.toISOString().slice(0, 10)) throw new HttpError(409, 'Cette facture n’est plus à régler.');
    if (invoice.transactions.length) throw new HttpError(409, 'Un paiement est déjà en cours pour cette facture.');
    const transaction = await tx.paymentTransaction.create({ data: {
      companyId, invoiceId, provider: provider.name, providerReference: provider.newReference(), currency: invoice.currency, amountMinor: invoice.amountMinor, createdBy: userId,
    }, select: { id: true, provider: true, providerReference: true, status: true } });
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'payment', entityId: transaction.id, action: 'payment.started', details: { provider: provider.name, invoice: invoice.number } });
    return transaction;
  });
}

const DUPLICATE_MARK = '~';
export const originalEventId = (eventId: string) => eventId.split(DUPLICATE_MARK)[0];

/**
 * Stores a verified event, and decides nothing. An event id seen before is kept
 * beside the first one under a name that includes its content: the worker can then
 * tell a harmless replay from a contradiction.
 */
export async function receivePaymentEvent(db: PrismaClient, provider: string, event: ProviderEvent) {
  const fingerprint = fingerprintOf(event);
  for (const eventId of [event.eventId, `${event.eventId}${DUPLICATE_MARK}${fingerprint}`]) {
    try {
      // createMany does not read the row back.
      await db.paymentEvent.createMany({ data: [{ provider, eventId, fingerprint, providerReference: event.providerReference, currency: event.currency, amountMinor: BigInt(event.amountMinor), providerStatus: event.status }] });
      return;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
    }
  }
}
