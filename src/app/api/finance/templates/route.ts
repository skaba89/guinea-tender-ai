import { z } from 'zod';
import { db } from '@/lib/db';
import { createTemplate, createTemplateSchema, deleteTemplate, deleteTemplateSchema, listTemplates, readTemplate } from '@/lib/financial-templates';
import { readRoute, writeRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';

const id = z.string().min(1).max(200);

/** Without templateId: the names. With it: the lines of one template. */
export const GET = readRoute(z.object({ companyId: id, templateId: id.optional() }).strict(), ({ companyId, templateId }, session) => templateId ? readTemplate(db, session.userId, companyId, templateId) : listTemplates(db, session.userId, companyId));
export const POST = writeRoute(createTemplateSchema, (input, session) => createTemplate(db, session.userId, input), { maxBytes: 512 * 1024, status: 201 });
export const DELETE = writeRoute(deleteTemplateSchema, (input, session) => deleteTemplate(db, session.userId, input));
