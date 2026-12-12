import type { PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { canAccessCompany } from './company-permissions';
import { channelEnabled, notificationChannels, notificationTemplates, type NotificationChannel, type NotificationPayload, type NotificationTemplate } from './notification-types';
import { HttpError } from './tenant-route';
import { withTenant } from './tenant-scope';

type Choice = { companyId: string; channel: NotificationChannel; template: NotificationTemplate; enabled: boolean; phone?: string };

/** Reminders about administrative files only go to people who may read them. */
export const mayReceive = (template: string, membership: { userId: string; companyId: string; role: string }) =>
  canAccessCompany({ ...membership, permission: template === 'document_expiring' ? 'vault:read' : 'company:read', membership });

export function getNotificationSettings(db: PrismaClient, userId: string, companyId: string) {
  return withTenant(db, userId, companyId, 'company:read', async tx => {
    const membership = await tx.companyMembership.findUniqueOrThrow({ where: { companyId_userId: { companyId, userId } } });
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    const preferences = await tx.notificationPreference.findMany({ where: { companyId, userId } });
    const history = await tx.notification.findMany({
      where: { companyId, userId }, orderBy: { createdAt: 'desc' }, take: 50,
      include: { history: { orderBy: { attempt: 'asc' }, select: { attempt: true, outcome: true, errorCode: true, createdAt: true } } },
    });
    return {
      email: user.email,
      phone: preferences.find(row => row.channel === 'whatsapp' && row.destination)?.destination ?? '',
      channels: notificationChannels.map(channel => ({ channel, available: channelEnabled(channel) })),
      templates: notificationTemplates.filter(template => mayReceive(template, membership)),
      enabled: preferences.filter(row => row.enabled).map(row => ({ channel: row.channel, template: row.template, consentAt: row.consentAt })),
      history: history.map(row => ({
        id: row.id, channel: row.channel, template: row.template, status: row.status, scheduledFor: row.scheduledFor, createdAt: row.createdAt,
        subject: (JSON.parse(row.payloadJson) as NotificationPayload).subject, attempts: row.history,
      })),
    };
  });
}

/**
 * Records or withdraws the consent of the signed-in person, for themselves only.
 * E-mails go to the address of the account: no other address can be entered.
 */
export function chooseNotification(db: PrismaClient, userId: string, input: Choice) {
  const { companyId, channel, template, enabled } = input;
  return withTenant(db, userId, companyId, 'company:read', async tx => {
    const membership = await tx.companyMembership.findUniqueOrThrow({ where: { companyId_userId: { companyId, userId } } });
    if (enabled && !mayReceive(template, membership)) throw new HttpError(403, 'Votre rôle ne donne pas accès à ces informations.');
    if (enabled && channel === 'whatsapp' && !input.phone) throw new HttpError(422, 'Indiquez un numéro WhatsApp au format international.');
    const data = enabled
      ? { enabled: true, consentAt: new Date(), destination: channel === 'whatsapp' ? input.phone : null }
      : { enabled: false, consentAt: null, destination: null };
    const key = { companyId, userId, channel, template };
    await tx.notificationPreference.upsert({ where: { companyId_userId_channel_template: key }, create: { ...key, ...data }, update: data });
    if (enabled && channel === 'whatsapp') await tx.notificationPreference.updateMany({ where: { companyId, userId, channel, enabled: true }, data: { destination: input.phone } });
    await recordAudit(tx, { companyId, actorId: userId, entityType: 'notification_preference', entityId: userId, action: enabled ? 'notification.consent_given' : 'notification.consent_withdrawn', details: { channel, template } });
    return { channel, template, enabled };
  });
}
