import { z } from 'zod';
import { citationSchema, MAX_SECTION_BODY, memoirSections, saveBidSection } from '@/lib/bid-sections';
import { db } from '@/lib/db';
import { memoirFailure, rejectConflict } from '@/lib/memoir-workspace';
import { writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);
const schema = z.object({
  companyId: id, bidDraftId: id, sectionKey: z.enum(memoirSections.map(section => section.key)),
  body: z.string().max(MAX_SECTION_BODY), citations: z.array(citationSchema).max(60),
  expectedVersion: z.number().int().min(0), origin: z.enum(['manual', 'generated', 'restored']),
}).strict();

export const POST = writeRoute(schema, async ({ citations, ...input }, { userId }) => rejectConflict(await memoirFailure(
  withTenant(db, userId, input.companyId, 'bid:write', tx => saveBidSection(tx, { ...input, citationsJson: JSON.stringify(citations), authorId: userId })))), { maxBytes: 512 * 1024 });
