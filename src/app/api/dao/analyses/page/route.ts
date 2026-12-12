import { z } from 'zod';
import { MAX_ANALYSIS_PAGES, pastePage } from '@/lib/dao-analysis';
import { daoFailure } from '@/lib/dao-analysis-http';
import { db } from '@/lib/db';
import { writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);
const schema = z.object({ companyId: id, id, page: z.number().int().min(1).max(MAX_ANALYSIS_PAGES), text: z.string().trim().min(1).max(15_000) }).strict();

/** Records the text of one page pasted by a person, when the document could not be read automatically. */
export const POST = writeRoute(schema, (input, { userId }) => daoFailure(
  withTenant(db, userId, input.companyId, 'bid:write', tx => pastePage(tx, { ...input, userId }))));
