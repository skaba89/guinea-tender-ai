import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { recordAudit } from './audit-log';
import { withCompanyScope, withUserScope } from './tenant-scope';
import { companyProfileSchema } from './company-profile';

export async function createCompanyForUser(db: PrismaClient, authenticatedUserId: string, input: unknown) {
  if (!authenticatedUserId.trim()) throw new Error('Authenticated user required');
  const profile = companyProfileSchema.parse(input);
  // The id is chosen first because the new row must already match the scope it is written in.
  const id = randomUUID();
  return withCompanyScope(db, id, async tx => {
    const company = await tx.company.create({ data: {
      id,
      legalName: profile.legalName, country: profile.country, profileJson: JSON.stringify(profile),
      memberships: { create: { userId: authenticatedUserId, role: 'owner' } },
    } });
    await recordAudit(tx, { companyId: id, actorId: authenticatedUserId, entityType: 'company', entityId: id, action: 'company.created' });
    return company;
  });
}
export async function listCompaniesForUser(db: PrismaClient, authenticatedUserId: string) {
  if (!authenticatedUserId.trim()) throw new Error('Authenticated user required');
  return withUserScope(db, authenticatedUserId, tx => tx.company.findMany({ where: { memberships: { some: { userId: authenticatedUserId } } }, orderBy: { legalName: 'asc' } }));
}
