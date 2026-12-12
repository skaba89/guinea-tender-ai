import { db } from '@/lib/db';
import { saveOfferVersion, saveVersionSchema } from '@/lib/financial-repository';
import { writeRoute } from '@/lib/tenant-route';

export const POST = writeRoute(saveVersionSchema, (input, session) => saveOfferVersion(db, session.userId, input), { maxBytes: 512 * 1024, status: 201 });
