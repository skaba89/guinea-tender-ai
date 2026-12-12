import { z } from 'zod';
import { recordAudit } from '@/lib/audit-log';
import { companyProfileSchema } from '@/lib/company-profile';
import { db } from '@/lib/db';
import { HttpError, readRoute, writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const companyId = z.string().trim().min(1).max(200);

export const GET = readRoute(z.object({ companyId }), ({ companyId }, { userId }) =>
  withTenant(db, userId, companyId, 'company:read', async tx => {
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { profileJson: true, updatedAt: true } });
    return { profile: companyProfileSchema.parse(JSON.parse(company.profileJson)), updatedAt: company.updatedAt };
  }));

const update = z.object({ companyId, baseUpdatedAt: z.iso.datetime({ offset: true }), profile: companyProfileSchema }).strict();

export const PUT = writeRoute(update, ({ companyId, baseUpdatedAt, profile }, { userId }) =>
  withTenant(db, userId, companyId, 'company:update', async tx => {
    const base = new Date(baseUpdatedAt);
    const updatedAt = new Date(Math.max(Date.now(), base.getTime() + 1));
    const changed = await tx.company.updateMany({
      where: { id: companyId, updatedAt: base },
      data: { legalName: profile.legalName, country: profile.country, profileJson: JSON.stringify(profile), updatedAt },
    });
    if (changed.count !== 1) throw new HttpError(409, 'Profile changed by someone else');
    await recordAudit(tx, {
      companyId, actorId: userId, entityType: 'company', entityId: companyId, action: 'company.profile_updated',
      details: { sectors: profile.sectors.length, skills: profile.skills.length, countries: profile.operatingCountries.length },
    });
    return { updatedAt };
  }));
