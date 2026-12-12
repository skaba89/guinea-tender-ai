import { z } from 'zod';
import { deleteAnalysis } from '@/lib/dao-analysis';
import { daoFailure } from '@/lib/dao-analysis-http';
import { db } from '@/lib/db';
import { writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

export const POST = writeRoute(z.object({ companyId: id, id }).strict(), (input, { userId }) => daoFailure(
  withTenant(db, userId, input.companyId, 'bid:write', async tx => { await deleteAnalysis(tx, { ...input, userId }); return { deleted: true }; })));
