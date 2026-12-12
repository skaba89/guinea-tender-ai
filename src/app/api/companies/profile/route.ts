import { z } from 'zod';
import { companyProfileSchema } from '@/lib/company-profile';
import { readCompanyProfile, StaleProfileError, updateCompanyProfile } from '@/lib/company-repository';
import { db } from '@/lib/db';
import { HttpError, readRoute, writeRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';
const companyId = z.string().trim().min(1).max(200);
const update = z.object({ companyId, baseUpdatedAt: z.iso.datetime({ offset: true }), profile: companyProfileSchema }).strict();

export const GET = readRoute(z.object({ companyId }), ({ companyId }, { userId }) => readCompanyProfile(db, userId, companyId));

export const PUT = writeRoute(update, async ({ companyId, baseUpdatedAt, profile }, { userId }) => {
  try { return await updateCompanyProfile(db, userId, companyId, new Date(baseUpdatedAt), profile); } catch (error) {
    if (error instanceof StaleProfileError) throw new HttpError(409, 'Profile changed by someone else');
    throw error;
  }
});
