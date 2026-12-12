import { db } from '@/lib/db';
import { uploadRoute } from '@/lib/vault-http';
import { replaceDocument, replaceSchema } from '@/lib/vault-repository';

export const dynamic = 'force-dynamic';
export const POST = uploadRoute(replaceSchema, (config, userId, input, file) => replaceDocument(db, config, userId, input, file));
