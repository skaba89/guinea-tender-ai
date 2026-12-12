import { z } from 'zod';
import { requestRenewal } from '@/lib/billing';
import { planNames } from '@/lib/billing-prices';
import { db } from '@/lib/db';
import { writeRoute } from '@/lib/tenant-route';

const schema = z.object({ companyId: z.string().trim().min(1).max(200), plan: z.enum(planNames), months: z.number().int().min(1).max(12) }).strict();

export const POST = writeRoute(schema, (input, session) => requestRenewal(db, session.userId, input), { maxBytes: 2048, status: 201 });
