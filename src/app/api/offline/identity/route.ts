import { z } from 'zod';
import { readRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';

/** Tells the device whose data it may keep. */
export const GET = readRoute(z.object({}).strict(), async (_input, session) => ({ userId: session.userId }));
