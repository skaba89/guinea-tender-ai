export const notificationChannels = ['email', 'whatsapp'] as const;
export type NotificationChannel = typeof notificationChannels[number];

export const notificationTemplates = ['deadline_reminder', 'internal_deadline', 'new_opportunity', 'document_expiring'] as const;
export type NotificationTemplate = typeof notificationTemplates[number];

/** What a message says. Stored with the notification, so the history shows what was sent. */
export type NotificationPayload = { subject: string; lines: string[]; path: string; uselessAfter: string | null };

/** A channel sends nothing until the operator enables it. */
export const channelEnabled = (channel: NotificationChannel) =>
  process.env[channel === 'email' ? 'NOTIFICATION_EMAIL_ENABLED' : 'NOTIFICATION_WHATSAPP_ENABLED'] === 'true';
