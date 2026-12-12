import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { attachmentHeader } from '@/lib/file-type';
import { readRoute } from '@/lib/tenant-route';
import { requireVault } from '@/lib/vault-http';
import { openVaultDocument } from '@/lib/vault-repository';

export const dynamic = 'force-dynamic';

const id = z.string().min(1).max(200);
const query = z.object({ companyId: id, documentId: id, version: z.coerce.number().int().positive().optional() }).strict();

export const GET = readRoute(query, async ({ companyId, documentId, version }, session) => {
  const file = await openVaultDocument(db, requireVault(), session.userId, companyId, documentId, version);
  return new NextResponse(new Uint8Array(file.bytes), { headers: {
    'Content-Type': file.mediaType,
    'Content-Disposition': attachmentHeader(file.fileName),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  } });
});
