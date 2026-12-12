// Background job: plans the reminders that are due, then sends them.
//   WORKER_DATABASE_URL=... APP_ORIGIN=https://... bun scripts/notification-worker.ts
// One pass, then exit: run it from a timer. Overlapping runs are safe.
// Nothing is planned nor sent on a channel until NOTIFICATION_EMAIL_ENABLED or
// NOTIFICATION_WHATSAPP_ENABLED is 'true', see docs/P08_NOTIFICATION_PROVIDERS.md.
import { PrismaClient } from '@prisma/client';
import { planNotifications } from '../src/lib/notification-planner';
import { enabledTransports } from '../src/lib/notification-transport';
import { deliverNotifications } from '../src/lib/notification-worker';

const url = process.env.WORKER_DATABASE_URL;
if (!url) throw new Error('WORKER_DATABASE_URL is required');
// The tenant scope helpers look at DATABASE_URL to know the engine.
process.env.DATABASE_URL = url;
const worker = new PrismaClient({ datasourceUrl: url });
const transports = enabledTransports();
try {
  const planned = await planNotifications(worker);
  const delivered = await deliverNotifications(worker, transports);
  console.log(JSON.stringify({ channels: transports.map(transport => transport.channel), created: planned.created, planningFailures: planned.failures, ...delivered }));
  if (planned.failures.length) process.exitCode = 1;
} finally {
  transports.forEach(transport => transport.close());
  await worker.$disconnect();
}
