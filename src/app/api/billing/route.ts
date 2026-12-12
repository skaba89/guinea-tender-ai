import { z } from 'zod';
import { getBilling } from '@/lib/billing';
import { db } from '@/lib/db';
import { readRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';

export const GET = readRoute(z.object({ companyId: z.string().trim().min(1).max(200) }).strict(), (input, session) => getBilling(db, session.userId, input.companyId));
