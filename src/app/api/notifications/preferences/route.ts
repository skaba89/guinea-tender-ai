import { z } from 'zod';
import { db } from '@/lib/db';
import { chooseNotification, getNotificationSettings } from '@/lib/notification-preferences';
import { notificationChannels, notificationTemplates } from '@/lib/notification-types';
import { readRoute, writeRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';

const id = z.string().trim().min(1).max(200);
const schema = z.object({
  companyId: id,
  channel: z.enum(notificationChannels),
  template: z.enum(notificationTemplates),
  enabled: z.boolean(),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/).optional(),
}).strict();

export const GET = readRoute(z.object({ companyId: id }).strict(), (input, session) => getNotificationSettings(db, session.userId, input.companyId));
export const POST = writeRoute(schema, (input, session) => chooseNotification(db, session.userId, input), { maxBytes: 2048 });
