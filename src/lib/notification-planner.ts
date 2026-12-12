import type { PrismaClient } from '@prisma/client';
import { readNotice } from './bid-repository';
import { openTaskStatuses } from './bid-review';
import { mayReceive } from './notification-preferences';
import { channelEnabled, type NotificationChannel, type NotificationPayload, type NotificationTemplate } from './notification-types';
import { getRankedOpportunities } from './ranked-opportunities';

const DAY = 86400000;
const noticeThresholds = [7, 3, 1];
const internalThresholds = [3, 1, 0];
const documentThresholds = [30, 15, 7, 0];
const MAX_DIGEST_LINES = 10;

const frenchDate = (value: string | Date) => new Date(value).toLocaleDateString('fr-FR', { timeZone: 'Africa/Conakry', dateStyle: 'long' });
// Conakry is on UTC all year, so calendar days can be compared as UTC days.
const daysUntil = (day: string, now: Date) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`)) / DAY);
const inDays = (days: number) => days === 0 ? 'aujourd’hui' : days === 1 ? 'demain' : `dans ${days} jours`;

/** The tightest threshold already reached: someone who subscribes late gets one reminder, not all of them. */
export function reachedThreshold(days: number, thresholds: readonly number[]) {
  if (days < 0) return null;
  return thresholds.filter(threshold => days <= threshold).sort((a, b) => a - b)[0] ?? null;
}

type Planned = { dedupeKey: string; payload: NotificationPayload };
type Context = { db: PrismaClient; companyId: string; userId: string; since: Date; now: Date };

/** Official deadline of the notices this person follows: the company's active bids and their favourites. */
async function noticeDeadlines({ db, companyId, userId, now }: Context): Promise<Planned[]> {
  const drafts = await db.bidDraft.findMany({ where: { companyId, stage: { not: 'archived' } }, select: { observation: { select: { identity: true } } } });
  const favorites = await db.opportunityMark.findMany({ where: { companyId, userId, favorite: true }, select: { identity: true } });
  const planned: Planned[] = [];
  for (const identity of new Set([...drafts.map(draft => draft.observation.identity), ...favorites.map(mark => mark.identity)])) {
    const latest = await db.tenderObservationVersion.findFirst({ where: { identity, provenance: 'verified_source' }, orderBy: [{ fetchedAt: 'desc' }, { id: 'desc' }] });
    const notice = latest && readNotice(latest.payloadJson);
    if (!notice?.deadlineAt || notice.status !== 'open') continue;
    const remaining = Date.parse(notice.deadlineAt) - now.getTime();
    const threshold = remaining > 0 ? reachedThreshold(remaining / DAY, noticeThresholds) : null;
    if (threshold === null) continue;
    const when = new Date(notice.deadlineAt).toLocaleString('fr-FR', { timeZone: 'Africa/Conakry', dateStyle: 'long', timeStyle: 'short' });
    planned.push({
      dedupeKey: JSON.stringify([identity, notice.deadlineAt, threshold]),
      payload: { subject: `Date limite le ${frenchDate(notice.deadlineAt)} : ${notice.title.slice(0, 150)}`, lines: [notice.title, `Acheteur : ${notice.issuer}`, `Date limite : ${when} (heure de Conakry)`], path: '/workspace/bids', uselessAfter: notice.deadlineAt },
    });
  }
  return planned;
}

/** Internal due dates this person answers for. */
async function internalDeadlines({ db, companyId, userId, now }: Context): Promise<Planned[]> {
  const drafts = await db.bidDraft.findMany({ where: { companyId, stage: { in: ['drafting', 'in_review'] }, internalDueOn: { not: null }, OR: [{ responsibleId: userId }, { responsibleId: null, createdBy: userId }] } });
  const tasks = await db.bidTask.findMany({ where: { companyId, assigneeId: userId, status: { in: openTaskStatuses }, dueOn: { not: null } }, include: { bidDraft: { select: { title: true } } } });
  const items = [
    ...drafts.map(draft => ({ id: draft.id, draftId: draft.id, dueOn: draft.internalDueOn!, title: draft.title, kind: 'Échéance interne', context: null as string | null })),
    ...tasks.map(task => ({ id: task.id, draftId: task.bidDraftId, dueOn: task.dueOn!, title: task.title, kind: 'Tâche à terminer', context: `Candidature : ${task.bidDraft.title}` })),
  ];
  return items.flatMap(item => {
    const days = daysUntil(item.dueOn, now), threshold = reachedThreshold(days, internalThresholds);
    if (threshold === null) return [];
    return [{
      dedupeKey: JSON.stringify([item.id, item.dueOn, threshold]),
      payload: {
        subject: `${item.kind} ${inDays(days)} : ${item.title.slice(0, 150)}`, lines: [item.title, ...(item.context ? [item.context] : []), `Échéance : ${frenchDate(`${item.dueOn}T00:00:00Z`)}`],
        path: `/workspace/bids/${item.draftId}`, uselessAfter: `${item.dueOn}T23:59:59.999Z`,
      },
    }];
  });
}

/** One digest a day of the relevant notices first collected since the last one. */
async function newOpportunities({ db, companyId, userId, since, now }: Context): Promise<Planned[]> {
  const previous = await db.notification.findFirst({ where: { companyId, userId, template: 'new_opportunity' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
  const from = previous && previous.createdAt > since ? previous.createdAt : since;
  const { opportunities } = await getRankedOpportunities(db, companyId, now);
  // "Relevant" means the same thing as on screen: domain and country both match.
  const relevant = opportunities.filter(item => item.priority !== 'REVIEW' && item.components.domain > 0 && item.components.geography > 0);
  if (!relevant.length) return [];
  const rows = await db.tenderObservationVersion.findMany({ where: { id: { in: relevant.map(item => item.observationId) } }, select: { id: true, identity: true } });
  const first = await db.tenderObservationVersion.groupBy({ by: ['identity'], where: { identity: { in: rows.map(row => row.identity) } }, _min: { createdAt: true } });
  const recent = new Set(first.filter(group => group._min.createdAt! > from).map(group => group.identity));
  const identityOf = new Map(rows.map(row => [row.id, row.identity]));
  const fresh = relevant.filter(item => recent.has(identityOf.get(item.observationId)!));
  if (!fresh.length) return [];
  const rest = fresh.length - MAX_DIGEST_LINES;
  return [{
    dedupeKey: `digest:${now.toISOString().slice(0, 10)}`,
    payload: {
      subject: fresh.length === 1 ? 'Une nouvelle opportunité correspond à votre profil' : `${fresh.length} nouvelles opportunités correspondent à votre profil`,
      lines: [...fresh.slice(0, MAX_DIGEST_LINES).map(item => item.title), ...(rest > 0 ? [`Et ${rest} autre(s).`] : []), 'Éligibilité à vérifier dans chaque avis.'], path: '/workspace/opportunities', uselessAfter: null,
    },
  }];
}

async function expiringDocuments({ db, companyId, now }: Context): Promise<Planned[]> {
  const documents = await db.vaultDocument.findMany({ where: { companyId, archivedAt: null, expiresOn: { not: null } }, select: { id: true, label: true, expiresOn: true } });
  return documents.flatMap(document => {
    const days = daysUntil(document.expiresOn!, now), threshold = reachedThreshold(days, documentThresholds);
    if (threshold === null) return [];
    return [{
      dedupeKey: JSON.stringify([document.id, document.expiresOn, threshold]),
      payload: { subject: `Pièce à renouveler : ${document.label.slice(0, 150)}`, lines: [document.label, `Valable jusqu’au ${frenchDate(`${document.expiresOn}T00:00:00Z`)} inclus.`], path: '/workspace/vault', uselessAfter: null },
    }];
  });
}

const planners: Record<NotificationTemplate, (context: Context) => Promise<Planned[]>> = {
  deadline_reminder: noticeDeadlines, internal_deadline: internalDeadlines, new_opportunity: newOpportunities, document_expiring: expiringDocuments,
};

/**
 * Creates what is due for everyone who consented. Running it twice, or on two
 * machines, changes nothing: the unique key of a notification names its subject.
 */
export async function planNotifications(worker: PrismaClient, now = new Date()) {
  let created = 0;
  const failures: string[] = [];
  const preferences = await worker.notificationPreference.findMany({ where: { enabled: true, consentAt: { not: null } } });
  for (const preference of preferences) {
    const { companyId, userId, template, consentAt } = preference;
    if (!channelEnabled(preference.channel as NotificationChannel) || !Object.hasOwn(planners, template)) continue;
    const membership = await worker.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } } });
    if (!membership || !mayReceive(template, membership)) continue;
    try {
      for (const item of await planners[template as NotificationTemplate]({ db: worker, companyId, userId, since: consentAt!, now })) {
        const key = { companyId, userId, channel: preference.channel, template, dedupeKey: item.dedupeKey };
        const existing = await worker.notification.findUnique({ where: { companyId_userId_channel_template_dedupeKey: key }, select: { id: true } });
        if (existing) continue;
        await worker.notification.upsert({ where: { companyId_userId_channel_template_dedupeKey: key }, create: { ...key, payloadJson: JSON.stringify(item.payload), scheduledFor: now }, update: {} });
        created += 1;
      }
    } catch (error) {
      // One company with unusable data must not stop the reminders of the others.
      failures.push(`${template}:${error instanceof Error ? error.name : 'unknown'}`);
    }
  }
  return { created, failures };
}
