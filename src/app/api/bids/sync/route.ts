import { db } from '@/lib/db';
import { applyOfflineEdit } from '@/lib/offline-apply';
import { syncSchema } from '@/lib/offline-queue';
import { writeRoute } from '@/lib/tenant-route';

export const POST = writeRoute(syncSchema, (input, session) => applyOfflineEdit(db, session.userId, input), { maxBytes: 131072 });
