import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { recordAudit } from './audit-log';
import { offerLineSchema } from './bpu-dqe';
import { HttpError } from './tenant-route';
import { withTenant } from './tenant-scope';

const id = z.string().trim().min(1).max(200), name = z.string().trim().min(1).max(100);
// A template never holds a price, a discount or a cost: those are decided for each offer.
const line = offerLineSchema.pick({ reference: true, designation: true, unit: true }).strict();
const lines = <T extends z.ZodType>(schema: T) => z.array(schema).min(1).max(300);
export const createTemplateSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('bpu'), companyId: id, name, lines: lines(line) }).strict(),
  z.object({ kind: z.literal('dqe'), companyId: id, name, lines: lines(line.extend({ quantity: offerLineSchema.shape.quantity }).strict()) }).strict(),
]);
export const deleteTemplateSchema = z.object({ companyId: id, templateId: id }).strict();
export type TemplateLine = { reference: string; designation: string; unit: string; quantity?: string };
export const MAX_TEMPLATES = 100;

export async function listTemplates(db: PrismaClient, userId: string, companyId: string) {
  return withTenant(db, userId, companyId, 'finance:read', async tx => ({
    templates: await tx.financialTemplate.findMany({ where: { companyId }, orderBy: [{ name: 'asc' }, { kind: 'asc' }], take: MAX_TEMPLATES, select: { id: true, name: true, kind: true } }),
  }));
}

export async function readTemplate(db: PrismaClient, userId: string, companyId: string, templateId: string) {
  return withTenant(db, userId, companyId, 'finance:read', async tx => {
    const template = await tx.financialTemplate.findFirst({ where: { id: templateId, companyId } });
    if (!template) throw new HttpError(404, 'Modèle introuvable.');
    return { id: template.id, name: template.name, kind: template.kind, lines: (JSON.parse(template.contentJson) as { lines: TemplateLine[] }).lines };
  });
}

export async function createTemplate(db: PrismaClient, userId: string, input: z.infer<typeof createTemplateSchema>) {
  const { companyId, kind, name, lines } = input;
  try {
    return await withTenant(db, userId, companyId, 'finance:write', async tx => {
      if (await tx.financialTemplate.count({ where: { companyId } }) >= MAX_TEMPLATES) throw new HttpError(409, `Votre entreprise a déjà ${MAX_TEMPLATES} modèles. Supprimez-en un.`);
      const template = await tx.financialTemplate.create({ data: { companyId, kind, name, contentJson: JSON.stringify({ lines }), createdBy: userId } });
      await recordAudit(tx, { companyId, actorId: userId, entityType: 'financial_template', entityId: template.id, action: 'finance.template_created', details: { kind, name } });
      return { id: template.id };
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') throw new HttpError(409, 'Un modèle porte déjà ce nom.');
    throw error;
  }
}

export async function deleteTemplate(db: PrismaClient, userId: string, input: z.infer<typeof deleteTemplateSchema>) {
  const { companyId, templateId } = input;
  return withTenant(db, userId, companyId, 'finance:write', async tx => {
    const removed = await tx.financialTemplate.deleteMany({ where: { id: templateId, companyId } });
    if (removed.count !== 1) throw new HttpError(404, 'Modèle introuvable.');
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'financial_template', entityId: templateId, action: 'finance.template_deleted' });
    return { id: templateId };
  });
}
