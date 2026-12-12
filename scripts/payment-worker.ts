// Background job: matches received payment events, then closes what has expired.
// It activates nothing: an operator confirms payments with scripts/payment-review.ts.
//   WORKER_DATABASE_URL=... bun scripts/payment-worker.ts
// One pass, then exit: run it from a timer. Overlapping runs are safe.
// Exit code 2 means that at least one payment waits for a person.
import { PrismaClient } from '@prisma/client';
import { listPayments } from '../src/lib/payment-review';
import { expireBilling, reconcilePayments, reviewOutcomes } from '../src/lib/payment-reconciliation';

const url = process.env.WORKER_DATABASE_URL;
if (!url) throw new Error('WORKER_DATABASE_URL is required');
const worker = new PrismaClient({ datasourceUrl: url });
try {
  const events = await reconcilePayments(worker), expired = await expireBilling(worker), waiting = (await listPayments(worker)).payments.length;
  console.log(JSON.stringify({ events, expired, waiting }));
  if (waiting || reviewOutcomes.some(outcome => events[outcome])) process.exitCode = 2;
} finally { await worker.$disconnect(); }
