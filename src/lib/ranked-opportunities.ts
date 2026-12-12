import type { PrismaClient } from '@prisma/client';
import { companyProfileSchema } from './company-profile';
import { currentStatus, latestNotices } from './opportunity-catalog';
import { rankOpportunities } from './opportunity-ranking';
import { withCompanyScope } from './tenant-scope';

// Caller must authorize the company. Uses the latest version per notice, never demo data.
export async function getRankedOpportunities(db: PrismaClient, companyId: string, now = new Date()) {
  const company = await withCompanyScope(db, companyId, tx => tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { profileJson: true } }));
  const profile = companyProfileSchema.parse(JSON.parse(company.profileJson));
  // Awards and past deadlines stay searchable in the catalogue; nothing can be prepared for them.
  const notices = (await latestNotices(db)).notices.filter(notice => currentStatus(notice.observation, now) !== 'closed');
  const ids = new Map(notices.map(notice => [notice.identity, notice.observationId]));
  const ranked = rankOpportunities(profile, notices.map(notice => notice.observation), now);
  return {
    generatedAt: now.toISOString(), policyVersion: 'discovery-v1', eligibilityVerified: false,
    opportunities: ranked.map(item => ({ ...item, observationId: ids.get(JSON.stringify([item.sourceId, item.externalReference]))! })),
  };
}
