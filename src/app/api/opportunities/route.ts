import { z } from 'zod';
import { db } from '@/lib/db';
import { latestNotices, noticeFilterSchema, searchNotices } from '@/lib/opportunity-catalog';
import { summarizePublisherFreshness } from '@/lib/source-freshness';
import { readRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const schema = noticeFilterSchema.extend({ companyId: z.string().trim().min(1).max(200) }).strict();

export const GET = readRoute(schema, async ({ companyId, ...filter }, { userId }) => {
  // Authorized first: the catalogue is public data, but this route is for members.
  await withTenant(db, userId, companyId, 'company:read', async () => undefined);
  const [notices, freshness] = await Promise.all([latestNotices(db), summarizePublisherFreshness(db)]);
  const result = await withTenant(db, userId, companyId, 'company:read', tx => searchNotices(tx, notices, { companyId, userId }, filter));
  return { ...result, freshness };
});
