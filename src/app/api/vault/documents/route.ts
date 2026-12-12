import { z } from 'zod';
import { db } from '@/lib/db';
import { readRoute, writeRoute } from '@/lib/tenant-route';
import { uploadRoute } from '@/lib/vault-http';
import { depositDocument, depositSchema, listDocuments, updateDocument, updateSchema } from '@/lib/vault-repository';

export const dynamic = 'force-dynamic';

const query = z.object({ companyId: z.string().min(1).max(200), archived: z.enum(['true', 'false']).default('false') }).strict();

export const GET = readRoute(query, ({ companyId, archived }, session) => listDocuments(db, session.userId, companyId, archived === 'true'));
export const POST = uploadRoute(depositSchema, (config, userId, input, file) => depositDocument(db, config, userId, input, file));
export const PATCH = writeRoute(updateSchema, (input, session) => updateDocument(db, session.userId, input));
