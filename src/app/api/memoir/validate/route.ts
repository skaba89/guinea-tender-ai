import { z } from 'zod';
import { memoirSections, validateBidSection } from '@/lib/bid-sections';
import { db } from '@/lib/db';
import { memoirFailure, rejectConflict } from '@/lib/memoir-workspace';
import { writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);
const schema = z.object({ companyId: id, bidDraftId: id, sectionKey: z.enum(memoirSections.map(section => section.key)), expectedVersion: z.number().int().min(1), acceptUnverified: z.boolean() }).strict();

export const POST = writeRoute(schema, async (input, { userId }) => rejectConflict(await memoirFailure(
  withTenant(db, userId, input.companyId, 'bid:approve', tx => validateBidSection(tx, { ...input, reviewerId: userId })))));
