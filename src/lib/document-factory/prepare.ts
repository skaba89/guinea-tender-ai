import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { listSections, listValidatedSections, memoirSections } from '../bid-sections';
import { assessDocumentValidity } from '../document-validity';
import { loadPriceSchedule } from '../financial-repository';
import { HttpError } from '../tenant-route';
import { withTenant, type TenantTx } from '../tenant-scope';
import { tenderObservationSchema } from '../tender-observation';
import { todayInGuinea } from '../vault-repository';
import { factoryInputSchema, letterSchema, type FactoryInput } from './input';
import { documentKindIds, MAX_DOSSIER_PIECES_BYTES } from './kinds';

const id = z.string().trim().min(1).max(200);
export const requestSchema = z.object({
  companyId: id, bidDraftId: id, kind: z.enum(documentKindIds),
  offerId: id.nullable(), pieceIds: z.array(id).max(60), letter: letterSchema,
}).strict();
export type DocumentRequest = z.infer<typeof requestSchema>;

// Only the fields a document needs; the analysis may carry more.
const storedRequirements = z.array(z.object({
  id: z.string(), page: z.number().int(), quote: z.string(), title: z.string().optional(), mandatory: z.enum(['yes', 'no', 'unknown']).catch('unknown'), review: z.string().optional(),
  compliance: z.enum(['met', 'unmet', 'unknown']).catch('unknown'), evidence: z.object({ label: z.string() }).nullable().catch(null),
}));

const undecided = (item: { mandatory: string; compliance: string }) => item.mandatory !== 'no' && item.compliance === 'unknown';
const unmet = (item: { mandatory: string; compliance: string }) => item.mandatory !== 'no' && item.compliance === 'unmet';

async function loadBid(tx: TenantTx, companyId: string, bidDraftId: string) {
  const bid = await tx.bidDraft.findFirst({ where: { id: bidDraftId, companyId }, include: { company: { select: { legalName: true, country: true } }, observation: { select: { payloadJson: true, externalReference: true, provenance: true } } } });
  if (!bid) throw new HttpError(404, 'Candidature introuvable.');
  return bid;
}

/**
 * A complete dossier holds validated sections only. The memoir asked for on its own is a
 * working document: it keeps the others, each one marked as a draft.
 */
async function loadContent(tx: TenantTx, companyId: string, bidDraftId: string, validatedOnly = false) {
  const all = await listSections(tx, companyId, bidDraftId), sections = validatedOnly ? await listValidatedSections(tx, companyId, bidDraftId) : all;
  const analyses = await tx.daoAnalysis.findMany({ where: { companyId, bidDraftId }, orderBy: { createdAt: 'asc' }, take: 20, select: { id: true, requirementsJson: true } });
  const requirements = analyses.flatMap(analysis => storedRequirements.parse(JSON.parse(analysis.requirementsJson)).filter(item => item.review !== 'rejected').map(item => ({
    title: item.title ?? item.quote.slice(0, 200), quote: item.quote, page: item.page, mandatory: item.mandatory, validated: item.review === 'validated', compliance: item.compliance, evidence: item.evidence?.label ?? null,
    answeredIn: sections.filter(section => section.citations.some(citation => citation.source === 'dao' && citation.analysisId === analysis.id && citation.requirementId === item.id)).map(section => section.title),
  })));
  const hasText = (section: { body: string }) => section.body.trim() !== '', written = sections.filter(hasText), kept = new Set(written.map(section => section.sectionKey));
  return {
    sections: written.map(section => ({ key: section.sectionKey, title: section.title, body: section.body, validated: section.status === 'validated', version: section.version, unverified: section.unverified })),
    missingSections: memoirSections.filter(section => !all.some(row => hasText(row) && row.sectionKey === section.key)).map(section => section.title),
    leftOutSections: all.filter(section => hasText(section) && !kept.has(section.sectionKey)).map(section => section.title),
    requirements: requirements.slice(0, 1000),
  };
}

/** What the page needs to choose the content of a document and to show what is still missing. */
export async function readPreparation(db: PrismaClient, userId: string, companyId: string, bidDraftId: string) {
  const content = await withTenant(db, userId, companyId, 'bid:write', async tx => {
    const bid = await loadBid(tx, companyId, bidDraftId), { sections, missingSections, requirements } = await loadContent(tx, companyId, bidDraftId);
    return {
      bid: { id: bid.id, title: bid.title, stage: bid.stage, version: bid.version },
      sections: sections.map(({ title, validated, unverified }) => ({ title, validated, unverified })), missingSections,
      requirements: { total: requirements.length, validated: requirements.filter(item => item.validated).length, undecided: requirements.filter(undecided).length, unmet: requirements.filter(unmet).length, unanswered: requirements.filter(item => item.mandatory !== 'no' && !item.answeredIn.length).length },
    };
  });
  const offers = await withTenant(db, userId, companyId, 'finance:read', tx => tx.financialOffer.findMany({ where: { companyId, bidDraftId }, orderBy: { updatedAt: 'desc' }, take: 50, select: { id: true, title: true, currentVersion: true, status: true } }));
  const today = todayInGuinea();
  const pieces = await withTenant(db, userId, companyId, 'vault:read', tx => tx.vaultDocument.findMany({ where: { companyId, archivedAt: null }, orderBy: [{ kind: 'asc' }, { label: 'asc' }], take: 200, select: { id: true, kind: true, label: true, issuedOn: true, expiresOn: true, currentVersion: true } }));
  return { ...content, offers, pieces: pieces.map(({ currentVersion, ...piece }) => ({ ...piece, hasFile: currentVersion > 0, validity: assessDocumentValidity(piece, today).status })) };
}

/** Freezes the content of the request. Each part is read with the permission that protects it. */
export async function freezeInput(db: PrismaClient, userId: string, request: DocumentRequest, now = new Date()): Promise<FactoryInput> {
  const { companyId, bidDraftId, kind } = request;
  const main = await withTenant(db, userId, companyId, 'bid:write', async tx => {
    const bid = await loadBid(tx, companyId, bidDraftId), content = await loadContent(tx, companyId, bidDraftId, kind === 'dossier_zip');
    const approval = bid.stage === 'approved' ? await tx.auditEvent.findFirst({ where: { companyId, entityType: 'bid', entityId: bid.id, action: 'bid.approved' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }) : null;
    return { bid, content, approval };
  });
  const schedule = request.offerId === null ? null : await withTenant(db, userId, companyId, 'finance:read', async tx => {
    // An offer of another bid would put the wrong price in the letter.
    if (!await tx.financialOffer.count({ where: { id: request.offerId!, companyId, bidDraftId } })) throw new HttpError(422, 'L’offre financière choisie n’est pas rattachée à cette candidature.');
    return loadPriceSchedule(tx, companyId, request.offerId!);
  });
  const today = now.toISOString().slice(0, 10), wanted = [...new Set(request.pieceIds)];
  const pieces = !wanted.length ? [] : await withTenant(db, userId, companyId, 'vault:read', async tx => {
    const rows = await tx.vaultDocument.findMany({ where: { companyId, id: { in: wanted }, archivedAt: null }, include: { versions: { orderBy: { version: 'desc' }, take: 1 } } });
    if (rows.length !== wanted.length) throw new HttpError(409, 'Une pièce choisie a été archivée ou n’existe plus. Rechargez la liste.');
    return wanted.map(pieceId => {
      const row = rows.find(candidate => candidate.id === pieceId)!, file = row.versions.at(0);
      if (!file) throw new HttpError(409, `La pièce « ${row.label} » n’a pas de fichier dans le coffre. Ajoutez-le ou retirez la pièce.`);
      return { documentId: row.id, versionId: file.id, version: file.version, keyId: file.keyId, kind: row.kind, label: row.label, fileName: file.fileName, sha256: file.sha256, sizeBytes: file.sizeBytes, expiresOn: row.expiresOn, validity: assessDocumentValidity(row, today).status };
    });
  });
  if (pieces.reduce((total, piece) => total + piece.sizeBytes, 0) > MAX_DOSSIER_PIECES_BYTES) throw new HttpError(413, 'Les pièces choisies dépassent 45 Mo au total. Retirez-en ou réduisez leur taille.');

  // The parts were read in several transactions: refuse a mixture of two states of the bid.
  // A change of section, offer or stage always touches the bid row.
  const { bid, content, approval } = main;
  const after = await withTenant(db, userId, companyId, 'bid:write', tx => loadBid(tx, companyId, bidDraftId));
  if (after.version !== bid.version || after.stage !== bid.stage || after.updatedAt.getTime() !== bid.updatedAt.getTime()) throw new HttpError(409, 'La candidature vient d’être modifiée. Relancez la production.');

  if (kind.startsWith('memoir') && !content.sections.length) throw new HttpError(422, 'Le mémoire technique est vide : rédigez au moins une section.');
  if (kind.startsWith('compliance') && !content.requirements.length) throw new HttpError(422, 'Aucune exigence du DAO n’est rattachée à cette candidature.');
  if (kind === 'offer_pdf' && !schedule) throw new HttpError(422, 'Choisissez l’offre financière à produire.');
  const notice = tenderObservationSchema.safeParse(JSON.parse(bid.observation.payloadJson));
  const approved = bid.stage === 'approved';
  return factoryInputSchema.parse({
    requestedAt: now.toISOString(), company: bid.company,
    bid: { id: bid.id, title: bid.title, stage: bid.stage, version: bid.version, approvedVersion: approved ? bid.version : null, approvedAt: approval?.createdAt.toISOString() ?? null },
    tender: {
      title: notice.success ? notice.data.title : bid.title, issuer: notice.success ? notice.data.issuer : 'Autorité contractante non renseignée',
      reference: bid.observation.externalReference, deadlineAt: notice.success ? notice.data.deadlineAt : null, demo: bid.observation.provenance === 'demo',
    },
    ...content, schedule, letter: request.letter, pieces,
  });
}
