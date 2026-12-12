import { z } from 'zod';
import { listSectionVersions } from '@/lib/bid-sections';
import { db } from '@/lib/db';
import { memoirFailure } from '@/lib/memoir-workspace';
import { readRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

export const GET = readRoute(z.object({ companyId: id, bidDraftId: id, sectionKey: id }).strict(), (input, { userId }) => memoirFailure(
  withTenant(db, userId, input.companyId, 'company:read', async tx => {
    const versions = await listSectionVersions(tx, input.companyId, input.bidDraftId, input.sectionKey);
    const names = new Map((await tx.user.findMany({ where: { id: { in: versions.map(version => version.authorId) } }, select: { id: true, name: true, email: true } })).map(user => [user.id, user.name || user.email]));
    return { versions: versions.map(({ authorId, ...version }) => ({ ...version, author: names.get(authorId) ?? 'Ancien membre' })) };
  })));
