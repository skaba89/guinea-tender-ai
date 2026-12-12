import { z } from 'zod';
import { db } from '@/lib/db';
import { changeOfferStatus, createOffer, createOfferSchema, listFinance, offerStatusSchema, readOffer } from '@/lib/financial-repository';
import { readRoute, writeRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';

const id = z.string().min(1).max(200);
const query = z.object({ companyId: id, offerId: id.optional(), version: z.coerce.number().int().positive().optional() }).strict();

/** Without offerId: everything the page lists. With it: one version, costs included. */
export const GET = readRoute(query, ({ companyId, offerId, version }, session) => offerId ? readOffer(db, session.userId, companyId, offerId, version) : listFinance(db, session.userId, companyId));
export const POST = writeRoute(createOfferSchema, (input, session) => createOffer(db, session.userId, input), { maxBytes: 512 * 1024, status: 201 });
export const PATCH = writeRoute(offerStatusSchema, (input, session) => changeOfferStatus(db, session.userId, input));
