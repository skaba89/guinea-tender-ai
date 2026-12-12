import { randomUUID } from 'node:crypto';
import type { Notification, PrismaClient } from '@prisma/client';
import { assessNotificationRetry } from './notification-delivery-policy';
import { mayReceive } from './notification-preferences';
import type { NotificationTransport, SendResult } from './notification-transport';
import type { NotificationPayload } from './notification-types';

const LEASE_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 5;
type Options = { owner?: string; now?: () => Date; limit?: number; appOrigin?: string };

/** Takes one due notification. The conditional update lets a single worker win. */
async function claim(worker: PrismaClient, channels: string[], owner: string, now: Date): Promise<Notification | null> {
  const free = { OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lt: now } }] };
  for (;;) {
    const candidate = await worker.notification.findFirst({ where: { status: 'pending', channel: { in: channels }, scheduledFor: { lte: now }, ...free }, orderBy: { scheduledFor: 'asc' } });
    if (!candidate) return null;
    const taken = await worker.notification.updateMany({
      where: { id: candidate.id, status: 'pending', attempts: candidate.attempts, ...free },
      // Counted before sending: a message that crashes the worker cannot be retried for ever.
      data: { leaseOwner: owner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), attempts: { increment: 1 } },
    });
    if (taken.count === 1) return { ...candidate, attempts: candidate.attempts + 1 };
  }
}

type Conclusion = { status: 'sent' | 'pending' | 'failed' | 'cancelled'; outcome: string; scheduledFor?: Date; providerStatus?: number | null; errorCode?: string | null; providerMessageId?: string | null };

/** Result and attempt commit together, and only if the lease is still ours. */
async function conclude(worker: PrismaClient, row: Notification, owner: string, conclusion: Conclusion, now: Date) {
  return worker.$transaction(async tx => {
    const closed = await tx.notification.updateMany({
      where: { id: row.id, leaseOwner: owner, attempts: row.attempts, status: 'pending' },
      data: { status: conclusion.status, leaseOwner: null, leaseExpiresAt: null, scheduledFor: conclusion.scheduledFor ?? row.scheduledFor, providerMessageId: conclusion.providerMessageId ?? null },
    });
    if (closed.count !== 1) return false;
    await tx.notificationAttempt.create({ data: { companyId: row.companyId, notificationId: row.id, attempt: row.attempts, outcome: conclusion.outcome, providerStatus: conclusion.providerStatus ?? null, errorCode: conclusion.errorCode ?? null, createdAt: now } });
    return true;
  });
}

/** Consent, membership and usefulness are checked again at the last moment. */
async function destinationOf(worker: PrismaClient, row: Notification, payload: NotificationPayload, now: Date): Promise<{ to: string } | { refused: string }> {
  const { companyId, userId, channel, template } = row;
  const preference = await worker.notificationPreference.findUnique({ where: { companyId_userId_channel_template: { companyId, userId, channel, template } } });
  if (!preference?.enabled || !preference.consentAt) return { refused: 'consent_withdrawn' };
  const membership = await worker.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } } });
  if (!membership || !mayReceive(template, membership)) return { refused: 'access_withdrawn' };
  if (payload.uselessAfter && Date.parse(payload.uselessAfter) <= now.getTime()) return { refused: 'too_late' };
  if (channel === 'whatsapp') return preference.destination ? { to: preference.destination } : { refused: 'no_destination' };
  return { to: (await worker.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })).email };
}

function concludeSend(row: Notification, result: SendResult, now: Date): Conclusion {
  if (result.ok) return { status: 'sent', outcome: 'accepted_by_provider', providerStatus: result.status, providerMessageId: result.providerMessageId };
  const policy = assessNotificationRetry(row.attempts, result.transient ? null : 400, result.retryAfterSeconds);
  const failure = { providerStatus: result.status, errorCode: result.errorCode };
  return policy.retry
    ? { status: 'pending', outcome: 'retry_scheduled', scheduledFor: new Date(now.getTime() + policy.delaySeconds! * 1000), ...failure }
    : { status: 'failed', outcome: 'failed', ...failure };
}

/**
 * Sends what is due. Delivery is at least once: if the process dies between the
 * provider's answer and the commit, the lease expires and the message is sent again
 * under the same identifier.
 */
export async function deliverNotifications(worker: PrismaClient, transports: NotificationTransport[], options: Options = {}) {
  const owner = options.owner ?? randomUUID(), clock = options.now ?? (() => new Date()), origin = options.appOrigin ?? process.env.APP_ORIGIN ?? '';
  const summary = { sent: 0, retried: 0, failed: 0, cancelled: 0 };
  if (!transports.length) return summary;
  if (!/^https?:\/\//.test(origin)) throw new Error('APP_ORIGIN is required for the links in messages');
  for (let handled = 0; handled < (options.limit ?? 200); handled += 1) {
    const now = clock(), row = await claim(worker, transports.map(transport => transport.channel), owner, now);
    if (!row) break;
    let conclusion: Conclusion;
    if (row.attempts > MAX_ATTEMPTS) conclusion = { status: 'failed', outcome: 'failed', errorCode: 'lease_lost' };
    else {
      const payload = JSON.parse(row.payloadJson) as NotificationPayload;
      const destination = await destinationOf(worker, row, payload, now);
      if ('refused' in destination) conclusion = { status: 'cancelled', outcome: 'cancelled', errorCode: destination.refused };
      else {
        const url = new URL(payload.path, origin).href;
        const text = [...payload.lines, '', url, '', `Vous recevez ce message car vous avez activé ce rappel. Pour l’arrêter : ${new URL('/workspace/notifications', origin).href}`].join('\n');
        const result = await transports.find(transport => transport.channel === row.channel)!.send({ id: row.id, template: row.template, to: destination.to, subject: payload.subject, text, url });
        conclusion = concludeSend(row, result, clock());
      }
    }
    if (!await conclude(worker, row, owner, conclusion, clock())) continue;
    summary[conclusion.status === 'pending' ? 'retried' : conclusion.status] += 1;
  }
  return summary;
}
