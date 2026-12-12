import { z } from 'zod';
import { manualRequirementSchema, requirementChangeSchema, reviewRequirements } from '@/lib/dao-analysis';
import { daoFailure } from '@/lib/dao-analysis-http';
import { db } from '@/lib/db';
import { writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);
const schema = z.object({ companyId: id, id, revision: z.number().int().min(0), changes: z.array(requirementChangeSchema).max(300).default([]), add: manualRequirementSchema.optional() }).strict()
  .refine(value => value.changes.length > 0 || value.add !== undefined);

export const POST = writeRoute(schema, (input, { userId }) => daoFailure(
  withTenant(db, userId, input.companyId, 'bid:write', tx => reviewRequirements(tx, { ...input, userId }))), { maxBytes: 256 * 1024 });
