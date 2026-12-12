import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { readPriceList, type PlanName } from './billing-prices';
import { HttpError } from './tenant-route';
import { sandboxAllowed } from './payment-provider';
import { withTenant } from './tenant-scope';

const MAX_OPEN_INVOICES = 3;
const invoiceFields = { id: true, number: true, plan: true, months: true, currency: true, amountMinor: true, status: true, dueOn: true, paidAt: true, createdAt: true } as const;

function priceList() {
  try { return readPriceList(); } catch { throw new HttpError(503, 'La configuration des tarifs est invalide. Contactez l’exploitant du service.'); }
}

export function getBilling(db: PrismaClient, userId: string, companyId: string) {
  return withTenant(db, userId, companyId, 'billing:manage', async tx => ({
    prices: priceList(),
    sandbox: sandboxAllowed(),
    invoices: await tx.invoice.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, take: 100, select: { ...invoiceFields, transactions: { orderBy: { createdAt: 'desc' }, take: 1, select: { provider: true, providerReference: true, status: true } } } }),
  }));
}

/**
 * Opens an invoice at the configured price. It changes nothing to the subscription:
 * only the payment worker, or an operator, can activate or extend it.
 */
export function requestRenewal(db: PrismaClient, userId: string, input: { companyId: string; plan: PlanName; months: number }, now = new Date()) {
  const { companyId, plan, months } = input;
  return withTenant(db, userId, companyId, 'billing:manage', async tx => {
    const list = priceList();
    const price = list?.prices.find(item => item.plan === plan && item.months === months);
    if (!list || !price) throw new HttpError(409, 'Aucun tarif n’est publié pour cette formule.');

    // Two identical requests at the same instant wait for each other on this row.
    await tx.company.update({ where: { id: companyId }, data: { updatedAt: now } });
    // Both cases need a person: the payment worker would not change the subscription either.
    const current = await tx.companySubscription.findUnique({ where: { companyId } });
    if (current?.status === 'suspended') throw new HttpError(409, 'L’abonnement est suspendu. Contactez DSIG Consulting.');
    if (current?.status === 'active' && current.validUntil > now && current.plan !== plan) throw new HttpError(409, 'Un changement de formule en cours d’abonnement se fait auprès de DSIG Consulting.');
    const open = await tx.invoice.findMany({ where: { companyId, status: 'open', dueOn: { gte: now.toISOString().slice(0, 10) } }, select: { plan: true, months: true, number: true } });
    const same = open.find(invoice => invoice.plan === plan && invoice.months === months);
    if (same) throw new HttpError(409, `La facture ${same.number} est déjà ouverte pour cette formule.`);
    if (open.length >= MAX_OPEN_INVOICES) throw new HttpError(409, 'Trop de factures ouvertes. Réglez-les ou attendez leur échéance.');

    const invoice = await tx.invoice.create({ data: {
      companyId, number: `T360-${now.toISOString().slice(0, 7).replace('-', '')}-${randomBytes(5).toString('hex').toUpperCase()}`,
      plan, months, currency: list.currency, amountMinor: price.amountMinor, createdBy: userId,
      dueOn: new Date(now.getTime() + list.paymentDays * 86400000).toISOString().slice(0, 10),
    }, select: invoiceFields });
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'invoice', entityId: invoice.id, action: 'invoice.created', details: { plan, months, currency: invoice.currency, amountMinor: invoice.amountMinor.toString() } });
    return invoice;
  });
}
