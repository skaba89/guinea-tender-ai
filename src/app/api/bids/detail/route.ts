import { z } from 'zod';
import { db } from '@/lib/db';
import { getBidDetail } from '@/lib/bid-collaboration';
import { readRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';

const id = z.string().trim().min(1).max(200);

export const GET = readRoute(z.object({ companyId: id, draftId: id }).strict(), (input, session) => getBidDetail(db, session.userId, input.companyId, input.draftId));
