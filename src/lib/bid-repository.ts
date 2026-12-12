import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { recordAudit } from './audit-log';
import { tenderObservationSchema } from './tender-observation';
import { withTenant } from './tenant-scope';

const input = z.object({
  companyId: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(500),
  observationId: z.string().trim().min(1).max(200),
}).strict();

export class NoticeUnavailableError extends Error {}

/** Reads the notice stored with a draft. Returns null when the payload is not usable. */
export function readNotice(payloadJson: string) {
  try {
    return tenderObservationSchema.parse(JSON.parse(payloadJson));
  } catch {
    return null;
  }
}

export async function createBidDraft(db: PrismaClient, userId: string, raw: unknown) {
  const data = input.parse(raw);
  return withTenant(db, userId, data.companyId, 'bid:write', async tx => {
    const notice = await tx.tenderObservationVersion.findUnique({ where: { id: data.observationId } });
    if (notice?.provenance !== 'verified_source') throw new NoticeUnavailableError('Verified notice required');
    const latest = await tx.tenderObservationVersion.findFirst({
      where: { identity: notice.identity, provenance: 'verified_source' },
      orderBy: [{ fetchedAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    const parsed = readNotice(notice.payloadJson);
    if (!parsed) throw new NoticeUnavailableError('Invalid notice');
    const open = parsed.provenance === 'verified_source' && parsed.status === 'open' && parsed.deadlineAt && Date.parse(parsed.deadlineAt) > Date.now();
    if (latest?.id !== notice.id || !open) throw new NoticeUnavailableError('Notice not currently open');

    const draft = await tx.bidDraft.create({ data: { ...data, createdBy: userId } });
    await recordAudit(tx, { companyId: data.companyId, actorId: userId, entityType: 'bid', entityId: draft.id, action: 'bid.created', details: { observationId: data.observationId } });
    return draft;
  });
}

export function listBidDrafts(db: PrismaClient, userId: string, companyId: string) {
  return withTenant(db, userId, companyId, 'company:read', async tx => {
    const drafts = await tx.bidDraft.findMany({
      where: { companyId },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: {
        observation: { select: { payloadJson: true } },
        _count: { select: { tasks: { where: { status: { in: ['todo', 'in_progress'] } } } } },
      },
    });
    const responsibleIds = [...new Set(drafts.flatMap(draft => draft.responsibleId ?? []))];
    const people = await tx.user.findMany({ where: { id: { in: responsibleIds } }, select: { id: true, name: true, email: true } });
    const names = new Map(people.map(person => [person.id, person.name || person.email]));
    return drafts.map(({ observation, _count, ...draft }) => {
      const notice = readNotice(observation.payloadJson);
      return {
        ...draft,
        issuer: notice?.issuer ?? null,
        deadlineAt: notice?.deadlineAt ?? null,
        responsibleName: draft.responsibleId ? names.get(draft.responsibleId) ?? null : null,
        openTasks: _count.tasks,
      };
    });
  });
}
