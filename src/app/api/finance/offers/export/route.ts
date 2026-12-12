import { NextResponse } from 'next/server';
import { z } from 'zod';
import { renderPriceSchedule } from '@/lib/bpu-dqe';
import { db } from '@/lib/db';
import { attachmentHeader, fileTypes } from '@/lib/file-type';
import { exportSchedule } from '@/lib/financial-repository';
import { HttpError, writeRoute } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';
import { reserveCompanyUsage } from '@/lib/usage-reservation';

const id = z.string().min(1).max(200);
const schema = z.object({ companyId: id, offerId: id, version: z.number().int().positive(), kind: z.enum(['bpu', 'dqe']) }).strict();

export const POST = writeRoute(schema, async ({ companyId, offerId, version, kind }, session) => {
  // Checked first, so that a refused caller does not consume the company's quota.
  await withTenant(db, session.userId, companyId, 'finance:read', async () => undefined);
  const quota = await reserveCompanyUsage(db, companyId, 'monthlyExports');
  if (!quota.allowed) throw quota.reason === 'quota_exhausted'
    ? new HttpError(429, 'Le quota d’exports du mois est atteint.')
    : new HttpError(403, 'Aucun abonnement actif : l’export n’est pas disponible.');
  const schedule = await exportSchedule(db, session.userId, companyId, offerId, kind, version);
  const name = `${kind.toUpperCase()} v${schedule.version}${schedule.validated ? '' : ' BROUILLON'} - ${schedule.title}`.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 150);
  return new NextResponse(new Uint8Array(renderPriceSchedule(kind, schedule)), { headers: {
    'Content-Type': fileTypes.xlsx, 'Content-Disposition': attachmentHeader(`${name}.xlsx`), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  } });
});
