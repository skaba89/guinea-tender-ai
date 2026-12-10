import { type NextRequest, NextResponse } from 'next/server';
import { RequestBodyError } from '@/lib/bounded-json';
import { authorizeCompany } from '@/lib/company-authorization';
import { DaoOcrError, daoGatewayOcrEnabled, extractDaoWithGateway, readDaoPdf } from '@/lib/dao-gateway-ocr';
import { db } from '@/lib/db';
import { resolveRequestSession } from '@/lib/session-http';
import { reserveCompanyUsage } from '@/lib/usage-reservation';

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: NextRequest) {
  if (!daoGatewayOcrEnabled()) return reply({ error: 'DAO Gateway OCR disabled' }, 503);
  if (!process.env.APP_ORIGIN || request.headers.get('origin') !== process.env.APP_ORIGIN) {
    return reply({ error: 'Forbidden' }, 403);
  }
  try {
    const session = await resolveRequestSession(db, request);
    if (!session) return reply({ error: 'Unauthorized' }, 401);
    const { companyId, file } = await readDaoPdf(request);
    if (!await authorizeCompany(db, session.userId, companyId, 'bid:write')) {
      return reply({ error: 'Forbidden' }, 403);
    }
    const quota = await reserveCompanyUsage(db, companyId, 'monthlyAiRuns');
    if (!quota.allowed) {
      return reply({ error: 'Feature quota unavailable' }, quota.reason === 'quota_exhausted' ? 429 : 403);
    }
    return reply(await extractDaoWithGateway(file));
  } catch (error) {
    if (error instanceof RequestBodyError || error instanceof DaoOcrError) {
      return reply({ error: error.message }, error.status);
    }
    return reply({ error: 'DAO OCR unavailable' }, 500);
  }
}
