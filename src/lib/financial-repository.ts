import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { recordAudit } from './audit-log';
import { currencySchema, offerLineSchema, priceScheduleSchema, type PriceSchedule } from './bpu-dqe';
import { calculateMargin, calculateOffer, CalculationError, type OfferLine, type OfferTax } from './financial-calculation';
import { HttpError } from './tenant-route';
import { withTenant, type TenantTx } from './tenant-scope';

const id = z.string().trim().min(1).max(200), title = z.string().trim().min(1).max(300);
const content = {
  lines: z.array(offerLineSchema).min(1).max(300),
  discountBasisPoints: z.number().int().min(0).max(10000),
  taxRuleIds: z.array(id).max(20),
  // Kept apart from the lines from the request down to the table.
  unitCosts: z.record(id, z.string().regex(/^\d{1,15}$/)),
};
export const createOfferSchema = z.object({ companyId: id, title, currency: currencySchema, bidDraftId: id.nullable(), ...content }).strict();
export const saveVersionSchema = z.object({ companyId: id, offerId: id, expectedVersion: z.number().int().positive(), title, bidDraftId: id.nullable(), ...content }).strict();
export const offerStatusSchema = z.object({ companyId: id, offerId: id, expectedVersion: z.number().int().positive(), action: z.enum(['validate', 'reopen']) }).strict();
export const createTaxRuleSchema = z.object({ companyId: id, label: z.string().trim().min(1).max(100), rateBasisPoints: z.number().int().min(0).max(10000) }).strict();
export const taxRuleActionSchema = z.object({ companyId: id, taxRuleId: id, action: z.enum(['validate', 'deactivate']) }).strict();

type OfferContent = { lines: OfferLine[]; discountBasisPoints: number; taxRuleIds: string[]; unitCosts: Record<string, string> };
const conflict = () => new HttpError(409, 'L’offre a été modifiée entre-temps. Rechargez-la avant de continuer.');

/** Amounts are always recomputed here; the figures shown by the page are never stored. */
async function prepareVersion(tx: TenantTx, companyId: string, input: OfferContent) {
  const ids = new Set(input.lines.map(line => line.id));
  if (Object.keys(input.unitCosts).some(key => !ids.has(key))) throw new HttpError(422, 'Un coût interne ne correspond à aucune ligne.');
  const rules = await tx.taxRule.findMany({ where: { companyId, id: { in: input.taxRuleIds }, active: true, validatedAt: { not: null } } });
  const taxes: OfferTax[] = input.taxRuleIds.map(ruleId => {
    const rule = rules.find(candidate => candidate.id === ruleId);
    if (!rule) throw new HttpError(422, 'Une taxe choisie n’est pas validée ou n’est plus active.');
    return { id: rule.id, label: rule.label, rateBasisPoints: rule.rateBasisPoints };
  });
  try {
    const totals = calculateOffer(input.lines, input.discountBasisPoints, taxes), margin = calculateMargin(input.lines, input.unitCosts, totals.netMinor);
    return {
      linesJson: JSON.stringify({ lines: input.lines, discountBasisPoints: input.discountBasisPoints }),
      internalJson: JSON.stringify({ unitCosts: input.unitCosts, costMinor: margin.costMinor.toString(), marginMinor: margin.marginMinor?.toString() ?? null }),
      taxesJson: JSON.stringify(totals.taxes.map(tax => ({ ...tax, amountMinor: tax.amountMinor.toString() }))),
      netMinor: totals.netMinor, taxMinor: totals.taxMinor, grossMinor: totals.grossMinor,
    };
  } catch (error) {
    if (error instanceof CalculationError) throw new HttpError(422, error.message);
    throw error;
  }
}

/**
 * An offer attached to a bid changes only while the bid is being drafted. The conditional
 * update locks the bid row and raises its version, so an approval based on an earlier
 * reading fails, and a change that arrives after the review request is refused.
 */
async function lockDraftingBids(tx: TenantTx, companyId: string, bidDraftIds: readonly (string | null)[]) {
  for (const bidDraftId of [...new Set(bidDraftIds)].filter(value => value !== null).sort()) {
    const locked = await tx.bidDraft.updateMany({ where: { id: bidDraftId, companyId, stage: 'drafting' }, data: { version: { increment: 1 } } });
    if (locked.count === 1) continue;
    if (!await tx.bidDraft.count({ where: { id: bidDraftId, companyId } })) throw new HttpError(404, 'Candidature introuvable.');
    throw new HttpError(409, 'La candidature est en revue ou déjà approuvée. Renvoyez-la en rédaction pour modifier son offre financière.');
  }
}

export async function createOffer(db: PrismaClient, userId: string, input: z.infer<typeof createOfferSchema>) {
  const { companyId } = input;
  return withTenant(db, userId, companyId, 'finance:write', async tx => {
    await lockDraftingBids(tx, companyId, [input.bidDraftId]);
    const version = await prepareVersion(tx, companyId, input);
    const offer = await tx.financialOffer.create({ data: { companyId, title: input.title, currency: input.currency, bidDraftId: input.bidDraftId, currentVersion: 1, createdBy: userId } });
    await tx.financialOfferVersion.create({ data: { ...version, companyId, offerId: offer.id, version: 1, createdBy: userId } });
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'financial_offer', entityId: offer.id, action: 'finance.offer_created', details: { version: 1, lines: input.lines.length } });
    return { id: offer.id, version: 1 };
  });
}

/** A saved version is immutable. Saving again adds one and withdraws the validation. */
export async function saveOfferVersion(db: PrismaClient, userId: string, input: z.infer<typeof saveVersionSchema>) {
  const { companyId, offerId, expectedVersion } = input, next = expectedVersion + 1;
  return withTenant(db, userId, companyId, 'finance:write', async tx => {
    const offer = await tx.financialOffer.findFirst({ where: { id: offerId, companyId }, select: { bidDraftId: true } });
    if (!offer) throw new HttpError(404, 'Offre introuvable.');
    await lockDraftingBids(tx, companyId, [offer.bidDraftId, input.bidDraftId]);
    const version = await prepareVersion(tx, companyId, input);
    const changed = await tx.financialOffer.updateMany({ where: { id: offerId, companyId, currentVersion: expectedVersion, bidDraftId: offer.bidDraftId }, data: { currentVersion: next, title: input.title, bidDraftId: input.bidDraftId, status: 'draft' } });
    if (changed.count !== 1) throw conflict();
    await tx.financialOfferVersion.create({ data: { ...version, companyId, offerId, version: next, createdBy: userId } });
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'financial_offer', entityId: offerId, action: 'finance.version_saved', details: { version: next, lines: input.lines.length } });
    return { id: offerId, version: next };
  });
}

/** Validation names the version that was read: a version saved meanwhile is not validated by accident. */
export async function changeOfferStatus(db: PrismaClient, userId: string, input: z.infer<typeof offerStatusSchema>) {
  const { companyId, offerId, expectedVersion, action } = input;
  return withTenant(db, userId, companyId, 'bid:approve', async tx => {
    const offer = await tx.financialOffer.findFirst({ where: { id: offerId, companyId }, select: { bidDraftId: true } });
    if (!offer) throw new HttpError(404, 'Offre introuvable.');
    await lockDraftingBids(tx, companyId, [offer.bidDraftId]);
    const changed = await tx.financialOffer.updateMany({
      where: { id: offerId, companyId, bidDraftId: offer.bidDraftId, currentVersion: expectedVersion, status: action === 'validate' ? 'draft' : 'validated' },
      data: { status: action === 'validate' ? 'validated' : 'draft' },
    });
    if (changed.count !== 1) throw conflict();
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'financial_offer', entityId: offerId, action: action === 'validate' ? 'finance.offer_validated' : 'finance.offer_reopened', details: { version: expectedVersion } });
    return { id: offerId };
  });
}

export async function listFinance(db: PrismaClient, userId: string, companyId: string) {
  return withTenant(db, userId, companyId, 'finance:read', async tx => {
    const offers = await tx.financialOffer.findMany({ where: { companyId }, orderBy: { updatedAt: 'desc' }, take: 200, select: { id: true, title: true, currency: true, status: true, currentVersion: true, updatedAt: true, bidDraftId: true, versions: { orderBy: { version: 'desc' }, take: 1, select: { netMinor: true, grossMinor: true } } } });
    return {
      offers: offers.map(({ versions, ...offer }) => ({ ...offer, netMinor: versions[0]?.netMinor ?? null, grossMinor: versions[0]?.grossMinor ?? null })),
      taxRules: await tx.taxRule.findMany({ where: { companyId, active: true }, orderBy: { createdAt: 'asc' }, take: 100, select: { id: true, label: true, rateBasisPoints: true, validatedAt: true } }),
      bids: await tx.bidDraft.findMany({ where: { companyId, stage: 'drafting' }, orderBy: { updatedAt: 'desc' }, take: 100, select: { id: true, title: true } }),
    };
  });
}

/** Internal view, with costs. Only for finance:read; never feed it to a document. */
export async function readOffer(db: PrismaClient, userId: string, companyId: string, offerId: string, version?: number) {
  return withTenant(db, userId, companyId, 'finance:read', async tx => {
    const offer = await tx.financialOffer.findFirst({ where: { id: offerId, companyId }, include: { bidDraft: { select: { title: true, stage: true } }, versions: { orderBy: { version: 'desc' }, take: 100, select: { version: true, createdAt: true, netMinor: true, grossMinor: true } } } });
    const row = offer && await tx.financialOfferVersion.findFirst({ where: { companyId, offerId, version: version ?? offer.currentVersion } });
    if (!offer || !row) throw new HttpError(404, 'Offre introuvable.');
    const { companyId: _company, createdBy: _author, ...visible } = offer;
    return { ...visible, version: row.version, ...JSON.parse(row.linesJson) as { lines: OfferLine[]; discountBasisPoints: number }, taxes: JSON.parse(row.taxesJson) as OfferTax[], unitCosts: JSON.parse(row.internalJson).unitCosts as Record<string, string> };
  });
}

/**
 * Buyer view of one version. internalJson is not even read from the table, and the strict
 * schema refuses any field that is not meant for the buyer.
 */
export async function loadPriceSchedule(tx: TenantTx, companyId: string, offerId: string, version?: number): Promise<PriceSchedule> {
  const offer = await tx.financialOffer.findFirst({ where: { id: offerId, companyId }, include: { company: { select: { legalName: true } }, bidDraft: { select: { title: true } } } });
  const row = offer && await tx.financialOfferVersion.findFirst({ where: { companyId, offerId, version: version ?? offer.currentVersion }, select: { version: true, linesJson: true, taxesJson: true, createdAt: true } });
  if (!offer || !row) throw new HttpError(404, 'Offre introuvable.');
  return priceScheduleSchema.parse({
    companyName: offer.company.legalName, title: offer.title, tenderTitle: offer.bidDraft?.title ?? null, currency: offer.currency,
    version: row.version, issuedOn: row.createdAt.toISOString().slice(0, 10),
    validated: offer.status === 'validated' && row.version === offer.currentVersion,
    ...JSON.parse(row.linesJson),
    taxes: (JSON.parse(row.taxesJson) as OfferTax[]).map(({ id: taxId, label, rateBasisPoints }) => ({ id: taxId, label, rateBasisPoints })),
  });
}

export async function createTaxRule(db: PrismaClient, userId: string, input: z.infer<typeof createTaxRuleSchema>) {
  return withTenant(db, userId, input.companyId, 'finance:write', async tx => {
    const rule = await tx.taxRule.create({ data: { ...input, createdBy: userId } });
    await recordAudit(tx, { companyId: input.companyId, actorId: userId, entityType: 'tax_rule', entityId: rule.id, action: 'finance.tax_proposed', details: { label: input.label, rateBasisPoints: input.rateBasisPoints } });
    return { id: rule.id };
  });
}

/** A rate is never edited: it is deactivated and another one is proposed, so that past offers keep their meaning. */
export async function changeTaxRule(db: PrismaClient, userId: string, input: z.infer<typeof taxRuleActionSchema>) {
  const { companyId, taxRuleId, action } = input, validate = action === 'validate';
  return withTenant(db, userId, companyId, 'bid:approve', async tx => {
    const changed = await tx.taxRule.updateMany({
      where: { id: taxRuleId, companyId, active: true, ...(validate ? { validatedAt: null } : {}) },
      data: validate ? { validatedAt: new Date(), validatedBy: userId } : { active: false },
    });
    if (changed.count !== 1) throw new HttpError(409, 'Cette taxe a déjà été traitée. Rechargez la page.');
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'tax_rule', entityId: taxRuleId, action: validate ? 'finance.tax_validated' : 'finance.tax_deactivated' });
    return { id: taxRuleId };
  });
}

/** Recorded before the file is produced: an export that fails afterwards is still visible. */
export async function exportSchedule(db: PrismaClient, userId: string, companyId: string, offerId: string, kind: 'bpu' | 'dqe', version?: number) {
  return withTenant(db, userId, companyId, 'finance:read', async tx => {
    const schedule = await loadPriceSchedule(tx, companyId, offerId, version);
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'financial_offer', entityId: offerId, action: 'finance.exported', details: { kind, version: schedule.version, validated: schedule.validated } });
    return schedule;
  });
}
