import { z } from 'zod';
import { attachAnalysis } from '@/lib/dao-analysis';
import { daoFailure } from '@/lib/dao-analysis-http';
import { db } from '@/lib/db';
import { writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

export const POST = writeRoute(z.object({ companyId: id, id, revision: z.number().int().min(0), bidDraftId: id }).strict(), (input, { userId }) => daoFailure(
  withTenant(db, userId, input.companyId, 'bid:write', tx => attachAnalysis(tx, { ...input, userId }))));
