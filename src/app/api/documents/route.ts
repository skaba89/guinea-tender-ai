import { z } from 'zod';
import { db } from '@/lib/db';
import { freezeInput, requestSchema } from '@/lib/document-factory/prepare';
import { changeDocumentJob, enqueueDocument, jobActionSchema, listDocumentJobs } from '@/lib/document-factory/queue';
import { requireFactoryStorage } from '@/lib/document-factory/storage';
import { HttpError, readRoute, writeRoute } from '@/lib/tenant-route';
import { reserveCompanyUsage } from '@/lib/usage-reservation';

export const GET = readRoute(z.object({ companyId: z.string().min(1).max(200) }).strict(), ({ companyId }, session) => listDocumentJobs(db, session.userId, companyId));

export const POST = writeRoute(requestSchema, async (request, session) => {
  requireFactoryStorage();
  // Frozen first: a refused or incomplete request must not consume the company's quota.
  const input = await freezeInput(db, session.userId, request);
  const quota = await reserveCompanyUsage(db, request.companyId, 'monthlyExports');
  if (!quota.allowed) throw quota.reason === 'quota_exhausted'
    ? new HttpError(429, 'Le quota d’exports du mois est atteint.')
    : new HttpError(403, 'Aucun abonnement actif : la production de documents n’est pas disponible.');
  return enqueueDocument(db, session.userId, request.companyId, request.kind, input);
}, { status: 202 });

export const PATCH = writeRoute(jobActionSchema, (input, session) => changeDocumentJob(db, session.userId, input));
