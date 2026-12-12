import { z } from 'zod';
import { canAccessCompany } from '@/lib/company-permissions';
import { listEvidence, readPage, viewAnalysis } from '@/lib/dao-analysis';
import { daoFailure } from '@/lib/dao-analysis-http';
import { db } from '@/lib/db';
import { HttpError, readRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

/** One analysis with the evidence that can be attached to it or, with `page`, the text read on that page. */
export const GET = readRoute(z.object({ companyId: id, id, page: z.coerce.number().int().min(1).max(300).optional() }).strict(), (input, { userId }) => daoFailure(
  withTenant(db, userId, input.companyId, 'company:read', async tx => {
    if (input.page) return readPage(tx, input.companyId, input.id, input.page);
    const row = await tx.daoAnalysis.findFirst({ where: { id: input.id, companyId: input.companyId } });
    if (!row) throw new HttpError(404, 'Analyse introuvable ou supprimée.', { code: 'not_found' });
    const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId: input.companyId, userId } } });
    return { analysis: viewAnalysis(row), evidence: await listEvidence(tx, input.companyId, canAccessCompany({ userId, companyId: input.companyId, permission: 'vault:read', membership })) };
  })));
