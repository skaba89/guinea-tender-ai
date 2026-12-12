import { z } from 'zod';
import { db } from '@/lib/db';
import { daoAssistantEnabled } from '@/lib/dsig-gateway';
import { memoirFailure, readMemoir } from '@/lib/memoir-workspace';
import { readRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

export const GET = readRoute(z.object({ companyId: id, bidDraftId: id }).strict(), async ({ companyId, bidDraftId }, { userId }) => ({
  ...await memoirFailure(withTenant(db, userId, companyId, 'company:read', tx => readMemoir(tx, companyId, bidDraftId))),
  assistant: daoAssistantEnabled(),
}));
