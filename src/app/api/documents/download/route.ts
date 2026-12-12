import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { openDocumentOutput } from '@/lib/document-factory/queue';
import { requireFactoryStorage } from '@/lib/document-factory/storage';
import { attachmentHeader } from '@/lib/file-type';
import { readRoute } from '@/lib/tenant-route';

const id = z.string().min(1).max(200);
export const GET = readRoute(z.object({ companyId: id, jobId: id }).strict(), async ({ companyId, jobId }, session) => {
  const file = await openDocumentOutput(db, requireFactoryStorage(), session.userId, companyId, jobId);
  return new NextResponse(new Uint8Array(file.bytes), { headers: {
    'Content-Type': file.mediaType, 'Content-Disposition': attachmentHeader(file.name), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  } });
});
