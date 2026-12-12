import { z } from 'zod';
import { getCompanyCockpit } from '@/lib/company-cockpit';
import { db } from '@/lib/db';
import { readRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';
const query = z.object({ companyId: z.string().trim().min(1).max(200) });
export const GET = readRoute(query, ({ companyId }, { userId }) => getCompanyCockpit(db, userId, companyId));
