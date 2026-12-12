import { z } from 'zod';
import { db } from '@/lib/db';
import { startPayment } from '@/lib/payment-intake';
import { sandboxProvider } from '@/lib/payment-provider';
import { HttpError, writeRoute } from '@/lib/tenant-route';

const id = z.string().trim().min(1).max(200);

export const POST = writeRoute(z.object({ companyId: id, invoiceId: id }).strict(), (input, session) => {
  const provider = sandboxProvider();
  if (!provider) throw new HttpError(503, 'Aucun moyen de paiement en ligne n’est activé.');
  return startPayment(db, session.userId, input, provider);
}, { maxBytes: 2048, status: 201 });
