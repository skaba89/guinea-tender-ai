import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { recordAudit } from './audit-log';
import { withCompanyScope, withTenant, withUserScope } from './tenant-scope';
import { companyProfileSchema, type CompanyProfile } from './company-profile';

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

export class StaleProfileError extends Error {}

export function readCompanyProfile(db: PrismaClient, userId: string, companyId: string) {
  return withTenant(db, userId, companyId, 'company:read', async tx => {
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { profileJson: true, updatedAt: true } });
    return { profile: companyProfileSchema.parse(JSON.parse(company.profileJson)), updatedAt: company.updatedAt };
  });
}

/** baseUpdatedAt is the version the user edited; a newer one raises StaleProfileError. */
export function updateCompanyProfile(db: PrismaClient, userId: string, companyId: string, baseUpdatedAt: Date, profile: CompanyProfile) {
  return withTenant(db, userId, companyId, 'company:update', async tx => {
    const updatedAt = new Date(Math.max(Date.now(), baseUpdatedAt.getTime() + 1));
    const changed = await tx.company.updateMany({
      where: { id: companyId, updatedAt: baseUpdatedAt },
      data: { legalName: profile.legalName, country: profile.country, profileJson: JSON.stringify(profile), updatedAt },
    });
    if (changed.count !== 1) throw new StaleProfileError();
    await recordAudit(tx, {
      companyId, actorId: userId, entityType: 'company', entityId: companyId, action: 'company.profile_updated',
      details: { sectors: profile.sectors.length, skills: profile.skills.length, countries: profile.operatingCountries.length },
    });
    return { updatedAt };
  });
}
