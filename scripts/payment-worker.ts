// Background job: matches received payment events, then closes what has expired.
//   WORKER_DATABASE_URL=... bun scripts/payment-worker.ts
// One pass, then exit: run it from a timer. Overlapping runs are safe.
// Exit code 2 means that at least one event needs a person.
import { PrismaClient } from '@prisma/client';
import { expireBilling, reconcilePayments, reviewOutcomes } from '../src/lib/payment-reconciliation';

const url = process.env.WORKER_DATABASE_URL;
if (!url) throw new Error('WORKER_DATABASE_URL is required');
const worker = new PrismaClient({ datasourceUrl: url });
try {
  const events = await reconcilePayments(worker), expired = await expireBilling(worker);
  console.log(JSON.stringify({ events, expired }));
  if (reviewOutcomes.some(outcome => events[outcome])) process.exitCode = 2;
} finally { await worker.$disconnect(); }
