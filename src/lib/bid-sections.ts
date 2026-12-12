import { randomUUID } from 'node:crypto';
import type { BidSection } from '@prisma/client';
import { z } from 'zod';
import { recordAudit } from './audit-log';
import { isPlainHeading, unverifiedSentences } from './memoir-claims';
import type { TenantTx } from './tenant-scope';

// The only way to write a memoir section: the online editor, the assisted drafting
// and the offline synchronisation all go through saveBidSection, inside withTenant
// (permission bid:write). Every save checks the version it was based on, keeps an
// immutable copy, recomputes the unverified claims and cancels a past validation.

export const memoirSections = [
  { key: 'understanding', title: 'Compréhension du besoin' },
  { key: 'methodology', title: 'Méthodologie' },
  { key: 'execution_plan', title: 'Plan d’exécution' },
  { key: 'schedule', title: 'Planning' },
  { key: 'human_means', title: 'Moyens humains' },
  { key: 'material_means', title: 'Moyens matériels' },
  { key: 'compliance_matrix', title: 'Conformité aux exigences' },
  { key: 'references', title: 'Références' },
] as const;

export const MAX_SECTION_BODY = 20_000;
export const sectionOrigins = ['manual', 'generated', 'offline', 'restored'] as const;
export type SectionOrigin = (typeof sectionOrigins)[number];

const id = z.string().trim().min(1).max(200);
const quote = z.string().trim().min(1).max(8_000);
export const citationSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('knowledge'), contentId: id, title: z.string().max(500).default(''), quote }).strict(),
  z.object({ source: z.literal('dao'), analysisId: id, requirementId: id, page: z.number().int().positive(), quote }).strict(),
]);
export type SectionCitation = z.infer<typeof citationSchema>;
const citationsSchema = z.array(citationSchema).max(60);

const saveSchema = z.object({
  companyId: id,
  bidDraftId: id,
  sectionKey: z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),
  body: z.string().max(MAX_SECTION_BODY).refine(value => !value.includes('\u0000')),
  citationsJson: z.string().max(200_000).optional(),
  expectedVersion: z.number().int().min(0),
  authorId: id,
  origin: z.enum(sectionOrigins),
}).strict();

export class BidSectionError extends Error {
  constructor(readonly code: 'draft_not_found' | 'draft_locked' | 'invalid_citation' | 'section_not_found' | 'unverified_claims' | 'empty_section') {
    super(code);
    this.name = 'BidSectionError';
  }
}

export type SectionView = {
  sectionKey: string; title: string; kind: string; position: number; body: string;
  citations: SectionCitation[]; unverified: string[]; status: string; version: number;
  updatedBy: string; updatedAt: string; validatedBy: string | null; validatedAt: string | null;
};

export function viewSection(row: BidSection): SectionView {
  return {
    sectionKey: row.sectionKey, title: row.title, kind: row.kind, position: row.position, body: row.body,
    citations: citationsSchema.parse(JSON.parse(row.citationsJson)),
    // Sections saved before titles were set aside still list them.
    unverified: z.array(z.string()).parse(JSON.parse(row.unverifiedJson)).filter(item => !isPlainHeading(item)),
    status: row.status, version: row.version,
    updatedBy: row.updatedBy, updatedAt: row.updatedAt.toISOString(),
    validatedBy: row.validatedBy, validatedAt: row.validatedAt?.toISOString() ?? null,
  };
}

const flatten = (value: string) => value.normalize('NFC').replace(/\s+/gu, ' ').trim();
const storedRequirements = z.array(z.object({ id: z.string(), page: z.number(), quote: z.string(), review: z.string().optional() }));

/**
 * Keeps the citations that still hold: an approved content of this company that
 * contains the quote, or a requirement of this bid that a person validated.
 */
async function checkCitations(tx: TenantTx, companyId: string, bidDraftId: string, citations: readonly SectionCitation[]) {
  const contentIds = citations.flatMap(item => item.source === 'knowledge' ? [item.contentId] : []);
  const analysisIds = citations.flatMap(item => item.source === 'dao' ? [item.analysisId] : []);
  const contents = contentIds.length === 0 ? [] : await tx.knowledgeContent.findMany({ where: { companyId, approved: true, id: { in: contentIds } }, select: { id: true, title: true, text: true } });
  const analyses = analysisIds.length === 0 ? [] : await tx.daoAnalysis.findMany({ where: { companyId, bidDraftId, id: { in: analysisIds } }, select: { id: true, requirementsJson: true } });
  const contentById = new Map(contents.map(row => [row.id, row]));
  const requirementsById = new Map(analyses.map(row => [row.id, storedRequirements.parse(JSON.parse(row.requirementsJson))]));

  const valid: SectionCitation[] = [];
  const withdrawn: SectionCitation[] = [];
  for (const item of citations) {
    if (item.source === 'knowledge') {
      const content = contentById.get(item.contentId);
      if (content && flatten(content.text).includes(flatten(item.quote))) valid.push({ ...item, title: content.title });
      else withdrawn.push(item);
    } else {
      const found = requirementsById.get(item.analysisId)?.some(row => row.id === item.requirementId && row.review === 'validated' && row.page === item.page && flatten(row.quote) === flatten(item.quote));
      (found ? valid : withdrawn).push(item);
    }
  }
  return { valid, withdrawn };
}

function claims(body: string, checked: { valid: SectionCitation[]; withdrawn: SectionCitation[] }) {
  return [
    ...checked.withdrawn.map(item => item.source === 'knowledge' ? `Référence retirée ou modifiée : ${item.title || item.contentId}` : `Exigence du DAO non validée (page ${item.page})`),
    ...unverifiedSentences(body, checked.valid.map(item => item.quote)),
  ];
}

/**
 * Locks the draft row and checks that it is still being written. The version moves too, so
 * that an approval based on an earlier reading of the draft fails. Returns null on success.
 */
export async function lockDraftingBid(tx: TenantTx, companyId: string, bidDraftId: string): Promise<'draft_locked' | 'draft_not_found' | null> {
  const touched = await tx.bidDraft.updateMany({ where: { id: bidDraftId, companyId, stage: 'drafting' }, data: { version: { increment: 1 } } });
  if (touched.count === 1) return null;
  return await tx.bidDraft.findFirst({ where: { id: bidDraftId, companyId }, select: { id: true } }) ? 'draft_locked' : 'draft_not_found';
}
async function lockWritableDraft(tx: TenantTx, companyId: string, bidDraftId: string) {
  const refusal = await lockDraftingBid(tx, companyId, bidDraftId);
  if (refusal) throw new BidSectionError(refusal);
}

export type SaveBidSectionInput = z.input<typeof saveSchema>;
export type SaveBidSectionResult = { conflict: false; section: SectionView } | { conflict: true; server: SectionView | null };

/**
 * expectedVersion is the version the text was written from; 0 means the section did not
 * exist. Without citationsJson the stored citations are kept. A replay of a save that
 * already succeeded (same author, same text) is accepted without a new version.
 * The audit event is written here: callers must not record a second one.
 */
export async function saveBidSection(tx: TenantTx, raw: SaveBidSectionInput): Promise<SaveBidSectionResult> {
  const input = saveSchema.parse(raw);
  await lockWritableDraft(tx, input.companyId, input.bidDraftId);
  const key = { bidDraftId: input.bidDraftId, sectionKey: input.sectionKey };
  const current = await tx.bidSection.findUnique({ where: { bidDraftId_sectionKey: key } });

  if ((current?.version ?? 0) !== input.expectedVersion) {
    const replayed = current !== null && input.citationsJson === undefined && current.version === input.expectedVersion + 1 && current.body === input.body && current.updatedBy === input.authorId;
    if (replayed) return { conflict: false, section: viewSection(current) };
    return { conflict: true, server: current ? viewSection(current) : null };
  }

  let citations: SectionCitation[];
  try { citations = citationsSchema.parse(JSON.parse(input.citationsJson ?? current?.citationsJson ?? '[]')); }
  catch { throw new BidSectionError('invalid_citation'); }
  const checked = await checkCitations(tx, input.companyId, input.bidDraftId, citations);
  // A citation sent by the caller must hold now. One stored earlier may have been withdrawn since: it is flagged.
  if (input.citationsJson !== undefined && checked.withdrawn.length > 0) throw new BidSectionError('invalid_citation');

  const version = input.expectedVersion + 1;
  const content = {
    body: input.body,
    citationsJson: JSON.stringify([...checked.valid, ...checked.withdrawn]),
    unverifiedJson: JSON.stringify(claims(input.body, checked)),
    status: 'draft', version, updatedBy: input.authorId, validatedBy: null, validatedAt: null,
  };
  const position = memoirSections.findIndex(section => section.key === input.sectionKey);
  const known = memoirSections[position];
  const section = current
    ? await tx.bidSection.update({ where: { id: current.id, version: input.expectedVersion }, data: content })
    : await tx.bidSection.create({ data: {
      id: randomUUID(), companyId: input.companyId, ...key, ...content,
      title: known?.title ?? input.sectionKey, kind: known?.key ?? 'free', position: known ? position : memoirSections.length,
    } });
  await tx.bidSectionVersion.create({ data: {
    companyId: input.companyId, sectionId: section.id, version, body: section.body,
    citationsJson: section.citationsJson, origin: input.origin, authorId: input.authorId,
  } });
  await recordAudit(tx, {
    companyId: input.companyId, actorId: input.authorId, entityType: 'bid_section', entityId: section.id, action: 'section.saved',
    details: { bidDraftId: input.bidDraftId, sectionKey: input.sectionKey, version, origin: input.origin },
  });
  return { conflict: false, section: viewSection(section) };
}

/** A person accepts the section as it stands. Requires bid:approve. Unverified claims must be accepted explicitly. */
export async function validateBidSection(tx: TenantTx, input: { companyId: string; bidDraftId: string; sectionKey: string; expectedVersion: number; reviewerId: string; acceptUnverified: boolean }): Promise<SaveBidSectionResult> {
  await lockWritableDraft(tx, input.companyId, input.bidDraftId);
  const current = await tx.bidSection.findFirst({ where: { companyId: input.companyId, bidDraftId: input.bidDraftId, sectionKey: input.sectionKey } });
  if (!current) throw new BidSectionError('section_not_found');
  if (current.version !== input.expectedVersion) return { conflict: true, server: viewSection(current) };
  if (!current.body.trim()) throw new BidSectionError('empty_section');
  // Recomputed now: an approval may have been withdrawn since the last save.
  const unverified = claims(current.body, await checkCitations(tx, input.companyId, input.bidDraftId, viewSection(current).citations));
  const shown = new Set(viewSection(current).unverified);
  // Accepting covers what the person had on screen, not a source withdrawn since.
  if (unverified.some(item => !input.acceptUnverified || !shown.has(item))) throw new BidSectionError('unverified_claims');
  const section = await tx.bidSection.update({ where: { id: current.id, version: current.version }, data: {
    status: 'validated', validatedBy: input.reviewerId, validatedAt: new Date(), unverifiedJson: JSON.stringify(unverified),
  } });
  await recordAudit(tx, {
    companyId: input.companyId, actorId: input.reviewerId, entityType: 'bid_section', entityId: section.id, action: 'section.validated',
    details: { bidDraftId: input.bidDraftId, sectionKey: input.sectionKey, version: section.version, acceptedUnverified: unverified.length },
  });
  return { conflict: false, section: viewSection(section) };
}

export async function listSections(tx: TenantTx, companyId: string, bidDraftId: string) {
  const rows = await tx.bidSection.findMany({ where: { companyId, bidDraftId }, orderBy: [{ position: 'asc' }, { sectionKey: 'asc' }] });
  return rows.map(viewSection);
}

/** For exports. `unverified` lists the claims the reviewer accepted without a source: an export must not hide them. */
export async function listValidatedSections(tx: TenantTx, companyId: string, bidDraftId: string) {
  return (await listSections(tx, companyId, bidDraftId)).filter(section => section.status === 'validated');
}

export async function listSectionVersions(tx: TenantTx, companyId: string, bidDraftId: string, sectionKey: string) {
  const section = await tx.bidSection.findFirst({ where: { companyId, bidDraftId, sectionKey }, select: { id: true } });
  if (!section) throw new BidSectionError('section_not_found');
  const rows = await tx.bidSectionVersion.findMany({ where: { companyId, sectionId: section.id }, orderBy: { version: 'desc' }, take: 50 });
  return rows.map(row => ({ version: row.version, body: row.body, origin: row.origin, authorId: row.authorId, createdAt: row.createdAt.toISOString() }));
}
