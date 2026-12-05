import type { PrismaClient } from '@prisma/client';
import { companyProfileSchema } from './company-profile';

export async function createCompanyForUser(db: PrismaClient, authenticatedUserId: string, input: unknown) {
  if (!authenticatedUserId.trim()) throw new Error('Authenticated user required');
  const profile = companyProfileSchema.parse(input);
  return db.company.create({ data: {
    legalName: profile.legalName, country: profile.country, profileJson: JSON.stringify(profile),
    memberships: { create: { userId: authenticatedUserId, role: 'owner' } },
  } });
}
export async function listCompaniesForUser(db: PrismaClient, authenticatedUserId: string) {
  if (!authenticatedUserId.trim()) throw new Error('Authenticated user required');
  return db.company.findMany({ where: { memberships: { some: { userId: authenticatedUserId } } }, orderBy: { legalName: 'asc' } });
}
