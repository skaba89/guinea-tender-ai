import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { resolveRequestSession } from '@/lib/session-http';
import { authorizeCompany } from '@/lib/company-authorization';
import { readBoundedJson, RequestBodyError } from '@/lib/bounded-json';
import { applyOfflineSection } from '@/lib/offline-section-store';

const id = z.string().trim().min(1).max(200);
const schema = z.object({
  companyId: id,
  draftId: id,
  sectionId: id,
  body: z.string().trim().min(1).max(8_000),
  baseUpdatedAt: z.iso.datetime({ offset: true }),
  expectedVersion: z.number().int().min(0).max(10_000),
}).strict();
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request: NextRequest) {
  try {
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') return reply({ error: 'Forbidden' }, 403);
    if (!process.env.APP_ORIGIN || request.headers.get('origin') !== process.env.APP_ORIGIN) return reply({ error: 'Forbidden' }, 403);
    const root = process.env.OFFLINE_SECTION_ROOT;
    if (!root) return reply({ error: 'Offline sync unavailable' }, 503);
    const session = await resolveRequestSession(db, request);
    if (!session) return reply({ error: 'Unauthorized' }, 401);
    const parsed = schema.safeParse(await readBoundedJson(request, 16_384));
    if (!parsed.success) return reply({ error: 'Invalid synchronization' }, 400);
    const value = parsed.data;
    if (!await authorizeCompany(db, session.userId, value.companyId, 'bid:write')) return reply({ error: 'Forbidden' }, 403);
    const result = await applyOfflineSection(root, { ...value, userId: session.userId, sensitive: false }, { companyId: value.companyId, userId: session.userId }, value.expectedVersion);
    if (result.conflict) return reply({ error: 'Conflict', requiresConflictReview: true, server: result.server, submissionAuthorized: false }, 409);
    return reply({ ...result, requiresConflictReview: false });
  } catch (error) {
    if (error instanceof RequestBodyError) return reply({ error: error.message }, error.status);
    if (error instanceof Error && error.message === 'Administrative documents are not cached offline') return reply({ error: error.message }, 400);
    return reply({ error: 'Synchronization unavailable' }, 500);
  }
}
