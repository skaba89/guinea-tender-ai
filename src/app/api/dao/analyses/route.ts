import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { listAnalyses, storeReadPages } from '@/lib/dao-analysis';
import { daoFailure } from '@/lib/dao-analysis-http';
import { DaoOcrError, daoGatewayOcrEnabled, extractDaoWithGateway, readDaoPdf } from '@/lib/dao-gateway-ocr';
import { db } from '@/lib/db';
import { daoAssistantEnabled } from '@/lib/dsig-gateway';
import { assertSameOrigin, failure, HttpError, readRoute, reply, requireSession } from '@/lib/tenant-route';
import { withTenant } from '@/lib/tenant-scope';
import { reserveCompanyUsage } from '@/lib/usage-reservation';

export const dynamic = 'force-dynamic';
const id = z.string().trim().min(1).max(200);

export const GET = readRoute(z.object({ companyId: id }).strict(), async ({ companyId }, { userId }) => {
  const rows = await withTenant(db, userId, companyId, 'company:read', tx => tx.daoAnalysis.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, take: 50 }));
  return { analyses: listAnalyses(rows), services: { reading: daoGatewayOcrEnabled(), assistant: daoAssistantEnabled() } };
});

const readingErrors: Record<DaoOcrError['status'], string> = {
  413: 'Ce PDF est trop volumineux ou dépasse 50 pages : découpez-le et envoyez les parties l’une après l’autre.',
  422: 'Ce PDF est illisible, protégé ou endommagé.',
  429: 'Le service de lecture est occupé. Réessayez dans une minute.',
  502: 'Le service de lecture a renvoyé une réponse inutilisable.',
  503: 'Le service de lecture ne répond pas. Réessayez, ou envoyez un dossier scanné en parties plus courtes.',
};

/** Receives a PDF. The file itself is not kept: only its fingerprint and the text of its pages are. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { userId } = await requireSession(request);
    const { companyId, file, bidDraftId, analysisId, manual } = await readDaoPdf(request);
    await withTenant(db, userId, companyId, 'bid:write', async () => undefined);

    const started = Date.now();
    let pages: Parameters<typeof storeReadPages>[1]['pages'] = [];
    if (!manual) {
      if (!daoGatewayOcrEnabled()) throw new HttpError(503, readingErrors[503], { code: 'reading_unavailable' });
      const quota = await reserveCompanyUsage(db, companyId, 'monthlyAiRuns');
      // 409 and not 403: the role is not the cause, and the page shows this text.
      if (!quota.allowed) throw new HttpError(quota.reason === 'quota_exhausted' ? 429 : 409, quota.reason === 'quota_exhausted' ? 'Le quota mensuel d’analyses est atteint.' : 'L’abonnement ne permet pas la lecture automatique.', { code: 'quota' });
      const result = await extractDaoWithGateway(file).catch(error => {
        if (error instanceof DaoOcrError) throw new HttpError(error.status, readingErrors[error.status], { code: 'reading_failed' });
        throw error;
      });
      pages = [...result.pages.map(page => ({ ...page, reason: null })), ...result.unresolvedPages].sort((a, b) => a.page - b.page);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const fileName = (file.name || 'dao.pdf').replace(/[\u0000-\u001f/\\]/g, ' ').slice(0, 200);
    return reply(await daoFailure(withTenant(db, userId, companyId, 'bid:write', tx => storeReadPages(tx, { companyId, userId, bidDraftId, analysisId, fileName, bytes, pages, readMs: Date.now() - started }))), 201);
  } catch (error) { return failure(error); }
}
