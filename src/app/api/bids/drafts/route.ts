import { z } from 'zod';
import { db } from '@/lib/db';
import { createBidDraft, listBidDrafts, NoticeUnavailableError } from '@/lib/bid-repository';
import { HttpError, readRoute, writeRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';

const id = z.string().trim().min(1).max(200);
const draftSchema = z.object({ companyId: id, title: z.string().trim().min(1).max(500), observationId: id }).strict();

export const GET = readRoute(z.object({ companyId: id }).strict(), (input, session) => listBidDrafts(db, session.userId, input.companyId));

export const POST = writeRoute(draftSchema, async (input, session) => {
  try {
    return await createBidDraft(db, session.userId, input);
  } catch (error) {
    if (error instanceof NoticeUnavailableError) throw new HttpError(409, 'Cet avis n’est plus ouvert ou a été remplacé.');
    throw error;
  }
}, { maxBytes: 8192, status: 201 });
