import { z } from 'zod';
import { db } from '@/lib/db';
import { readPreparation } from '@/lib/document-factory/prepare';
import { readRoute } from '@/lib/tenant-route';

const id = z.string().min(1).max(200);
export const GET = readRoute(z.object({ companyId: id, bidDraftId: id }).strict(), ({ companyId, bidDraftId }, session) => readPreparation(db, session.userId, companyId, bidDraftId));
