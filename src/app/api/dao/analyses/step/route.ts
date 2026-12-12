import { z } from 'zod';
import { analyseNextBatch } from '@/lib/dao-analysis';
import { daoFailure } from '@/lib/dao-analysis-http';
import { db } from '@/lib/db';
import { daoAssistantEnabled } from '@/lib/dsig-gateway';
import { HttpError, writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';
import { reserveCompanyUsage } from '@/lib/usage-reservation';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

/** Analyses the next batch of pages. The page calls it until every batch is done; it can stop and resume at any time. */
export const POST = writeRoute(z.object({ companyId: id, id, useModel: z.boolean() }).strict(), async (input, { userId }) => {
  if (input.useModel && !daoAssistantEnabled()) throw new HttpError(503, 'L’assistant est indisponible. Continuez avec le repérage par mots-clés.', { code: 'assistant_unavailable' });
  // The call to the model runs outside any transaction.
  await withTenant(db, userId, input.companyId, 'bid:write', async () => undefined);
  return daoFailure(analyseNextBatch(db, { companyId: input.companyId, userId, id: input.id }, {
    useModel: input.useModel, reserve: async () => (await reserveCompanyUsage(db, input.companyId, 'monthlyAiRuns')).allowed,
  }));
});
