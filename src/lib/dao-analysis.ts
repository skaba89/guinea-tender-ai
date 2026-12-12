import { createHash, randomUUID } from 'node:crypto';
import type { DaoAnalysis, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { recordAudit } from './audit-log';
import { lockDraftingBid } from './bid-sections';
import { evaluateCompliance } from './compliance';
import { validateDaoExtraction } from './dao-extraction';
import { flatText, passageBatches, readSelection, ruleReading, ruleSection, selectionPrompt, splitPassages, type Passage } from './dao-passages';
import { gatewayChat, GatewayError, MAX_ANSWER_TOKENS, type GatewayAnswer } from './dsig-gateway';
import { withCompanyScope, type TenantTx } from './tenant-scope';

// One analysed DAO. The pages are read by the Gateway when the file is received; the
// requirements are then searched batch by batch, each batch being saved on its own.
// An interrupted analysis therefore resumes where it stopped, without losing anything.

export const MAX_ANALYSIS_PAGES = 300;
const LEASE_MS = 5 * 60_000;

const pageSchema = z.object({
  page: z.number().int().positive(), part: z.number().int().min(0), text: z.string(),
  method: z.string(), confidence: z.number().nullable(),
  // Set when the reading is doubtful: the page must be compared with the original.
  reason: z.enum(['gateway_warning', 'text_missing', 'ocr_confidence_missing', 'ocr_confidence_low']).nullable(),
});
export type AnalysisPage = z.infer<typeof pageSchema>;

const requirementSchema = z.object({
  id: z.string(), title: z.string(), section: z.enum(['administrative', 'technical', 'financial']), mandatory: z.enum(['yes', 'no', 'unknown']),
  page: z.number().int().positive(), quote: z.string(),
  // False only for a quote typed by a person from a page that the application could not read.
  compared: z.boolean(),
  origin: z.enum(['model', 'rule', 'both', 'manual']),
  review: z.enum(['pending', 'validated', 'rejected']), reviewedBy: z.string().nullable(), reviewedAt: z.string().nullable(),
  compliance: z.enum(['met', 'unmet', 'unknown']),
  evidence: z.object({ kind: z.enum(['knowledge', 'vault']), id: z.string(), label: z.string() }).nullable(),
  note: z.string(),
});
export type DaoRequirement = z.infer<typeof requirementSchema>;

const metricsSchema = z.object({
  revision: z.number().int().default(0),
  parts: z.array(z.object({ fileName: z.string(), sha256: z.string(), firstPage: z.number(), pages: z.number(), readMs: z.number() })).default([]),
  nextBatch: z.number().int().default(0),
  modelCalls: z.number().default(0), modelMs: z.number().default(0), slowestCallMs: z.number().default(0),
  promptTokens: z.number().default(0), completionTokens: z.number().default(0),
  invalidAnswers: z.number().default(0), gatewayFailures: z.number().default(0), ruleOnlyBatches: z.number().default(0),
  // Quota units already taken: one for each started group of batches, whatever the number of attempts.
  reservedUnits: z.number().int().default(0),
  lease: z.object({ owner: z.string(), expiresAt: z.number() }).nullable().default(null),
});
export type AnalysisMetrics = z.infer<typeof metricsSchema>;

export class DaoAnalysisError extends Error {
  constructor(readonly code: 'not_found' | 'conflict' | 'draft_not_found' | 'draft_locked' | 'duplicate_file' | 'too_many_pages' | 'unknown_requirement' | 'quote_not_found' | 'evidence_not_found' | 'not_validated' | 'busy' | 'read_automatically' | 'page_reviewed' | 'already_attached') { super(code); this.name = 'DaoAnalysisError'; }
}

const read = (row: DaoAnalysis) => ({
  pages: z.array(pageSchema).parse(JSON.parse(row.pagesJson)),
  requirements: z.array(requirementSchema).parse(JSON.parse(row.requirementsJson)),
  metrics: metricsSchema.parse(JSON.parse(row.metricsJson)),
});

/** The update takes the row lock: whoever reads next sees what the previous writer saved. */
async function lockAnalysis(tx: TenantTx, companyId: string, id: string) {
  const locked = await tx.daoAnalysis.updateMany({ where: { id, companyId }, data: { updatedAt: new Date() } });
  if (locked.count !== 1) throw new DaoAnalysisError('not_found');
  const row = await tx.daoAnalysis.findUniqueOrThrow({ where: { id } });
  return { row, ...read(row) };
}

/** Requirements attached to a bid are frozen with it. */
async function lockDraft(tx: TenantTx, companyId: string, bidDraftId: string | null) {
  const refusal = bidDraftId && await lockDraftingBid(tx, companyId, bidDraftId);
  if (refusal) throw new DaoAnalysisError(refusal);
}

const summary = (requirements: readonly DaoRequirement[]) => {
  const validated = requirements.filter(item => item.review === 'validated');
  // "Not stated" counts as mandatory until a person decides otherwise.
  const result = evaluateCompliance(validated.map(item => ({ id: item.id, mandatory: item.mandatory !== 'no', status: item.compliance, evidenceId: item.evidence?.id })));
  return {
    total: requirements.length, pending: requirements.filter(item => item.review === 'pending').length, validated: validated.length,
    rejected: requirements.filter(item => item.review === 'rejected').length, unmet: result.blockers.length, toJustify: result.pending.length,
  };
};

/** Passages of a page that no requirement, pending, validated or rejected, quotes in full. */
function remainingPassages(page: { page: number; text: string }, requirements: readonly DaoRequirement[]) {
  const quotes = requirements.filter(item => item.page === page.page).map(item => flatText(item.quote));
  return splitPassages(page.text).filter(text => !quotes.some(quote => quote.includes(flatText(text))));
}

export function viewAnalysis(row: DaoAnalysis) {
  const { pages, requirements, metrics } = read(row), { lease, ...figures } = metrics;
  return {
    id: row.id, bidDraftId: row.bidDraftId, fileName: row.fileName, status: row.status, engine: row.engine, model: row.model, errorCode: row.errorCode,
    createdBy: row.createdBy, createdAt: row.createdAt.toISOString(), revision: metrics.revision, running: lease !== null && lease.expiresAt > Date.now(),
    // `remaining`: passages that nobody has taken as a requirement. They are shown so that the list never looks complete.
    pages: pages.map(({ text, ...page }) => ({ ...page, characters: text.length, remaining: remainingPassages({ page: page.page, text }, requirements).length })),
    batches: passageBatches(pages).length, metrics: figures, requirements, summary: summary(requirements),
  };
}

export function listAnalyses(rows: readonly DaoAnalysis[]) {
  return rows.map(row => {
    const { pages, requirements } = read(row);
    return { id: row.id, bidDraftId: row.bidDraftId, fileName: row.fileName, status: row.status, createdAt: row.createdAt.toISOString(), pages: pages.length, summary: summary(requirements) };
  });
}

type ReadPage = { page: number; text: string; method: string; confidence: number | null; reason: AnalysisPage['reason'] };

/** No file was read by the service: the pages, if any, were pasted by a person. */
const unreadFile = (metrics: AnalysisMetrics) => metrics.parts.every(part => part.pages === 0);

/** Creates the analysis, or adds the next file of a long document to an existing one. Without pages, the requirements are typed by hand. */
export async function storeReadPages(tx: TenantTx, input: { companyId: string; userId: string; bidDraftId: string | null; analysisId: string | null; fileName: string; bytes: Uint8Array; pages: readonly ReadPage[]; readMs: number }) {
  const sha256 = createHash('sha256').update(input.bytes).digest('hex');
  const current = input.analysisId ? await lockAnalysis(tx, input.companyId, input.analysisId) : null;
  await lockDraft(tx, input.companyId, current ? current.row.bidDraftId : input.bidDraftId);
  // Pages read by the service replace those that were pasted while it was missing.
  const replaced = current !== null && input.pages.length > 0 && unreadFile(current.metrics) && current.pages.length > 0;
  const before = replaced ? [] : current?.pages ?? [];
  // A file first recorded without being read can be sent again to be read.
  const parts = (current?.metrics.parts ?? []).filter(part => part.sha256 !== sha256 || part.pages > 0);
  if (parts.some(part => part.sha256 === sha256)) throw new DaoAnalysisError('duplicate_file');
  if (before.length + input.pages.length > MAX_ANALYSIS_PAGES) throw new DaoAnalysisError('too_many_pages');

  const pages: AnalysisPage[] = [...before, ...input.pages.map(page => ({ page: before.length + page.page, part: parts.length, text: page.text.replaceAll('\u0000', ''), method: page.method, confidence: page.confidence, reason: page.reason }))];
  const metrics = metricsSchema.parse({ ...current?.metrics, ...(replaced ? { nextBatch: 0 } : {}), revision: (current?.metrics.revision ?? 0) + 1, parts: [...parts, { fileName: input.fileName, sha256, firstPage: before.length + 1, pages: input.pages.length, readMs: input.readMs }] });
  const data = { ...(replaced ? { requirementsJson: JSON.stringify(current.requirements.filter(item => item.review !== 'pending')) } : {}), pagesJson: JSON.stringify(pages), metricsJson: JSON.stringify(metrics), status: unreadFile(metrics) ? 'manual' : 'pending', errorCode: null };
  const row = current
    ? await tx.daoAnalysis.update({ where: { id: current.row.id }, data })
    : await tx.daoAnalysis.create({ data: { ...data, companyId: input.companyId, bidDraftId: input.bidDraftId, fileName: input.fileName, sha256, createdBy: input.userId } });
  await recordAudit(tx, { companyId: input.companyId, actorId: input.userId, entityType: 'dao_analysis', entityId: row.id, action: current ? 'dao.file_added' : 'dao.received', details: { sha256, pages: input.pages.length } });
  return viewAnalysis(row);
}

const titleOf = (quote: string) => quote.length <= 110 ? quote : `${quote.slice(0, quote.lastIndexOf(' ', 110) > 60 ? quote.lastIndexOf(' ', 110) : 110)}…`;

function requirementsOf(batch: readonly Passage[], selection: ReturnType<typeof readSelection>, pages: readonly AnalysisPage[]): DaoRequirement[] {
  const found = batch.flatMap((passage, index) => {
    const chosen = selection?.get(index), rule = ruleReading(passage.text);
    if (!chosen && !rule.found) return [];
    return [{
      id: randomUUID(), title: titleOf(passage.text), section: chosen?.section ?? ruleSection(passage.text),
      mandatory: chosen && chosen.mandatory !== 'unknown' ? chosen.mandatory : rule.mandatory,
      page: passage.page, quote: passage.text, compared: true, origin: chosen ? (rule.found ? 'both' as const : 'model' as const) : 'rule' as const,
      review: 'pending' as const, reviewedBy: null, reviewedAt: null, compliance: 'unknown' as const, evidence: null, note: '',
    }];
  });
  // Last barrier before storage: every quote is compared word for word with its page.
  validateDaoExtraction(JSON.stringify({ requirements: found.map(({ id, title, section, mandatory, page, quote }) => ({ id, title, section, mandatory, page, quote })) }), pages.map(({ page, text }) => ({ page, text })));
  return found;
}

// One unit of the monthly quota covers ten batches, about twenty pages, and is reserved before the model is called.
const BATCHES_PER_UNIT = 10;
type StepOptions = { useModel: boolean; reserve?: () => Promise<boolean>; ask?: (prompt: string, maxTokens: number) => Promise<GatewayAnswer> };

/** Processes the next batch. The caller has authorized the company. Two concurrent calls never process the same batch. */
export async function analyseNextBatch(db: PrismaClient, scope: { companyId: string; userId: string; id: string }, options: StepOptions) {
  const owner = randomUUID();
  const work = await withCompanyScope(db, scope.companyId, async tx => {
    const { row, pages, metrics } = await lockAnalysis(tx, scope.companyId, scope.id);
    const batches = passageBatches(pages);
    if (metrics.lease && metrics.lease.expiresAt > Date.now()) throw new DaoAnalysisError('busy');
    if (metrics.nextBatch >= batches.length) {
      if (row.status === 'review' || row.status === 'manual') return null;
      await tx.daoAnalysis.update({ where: { id: row.id }, data: { status: 'review' } });
      return null;
    }
    // Checked before the call to the model, and locked when its answer is saved.
    if (row.bidDraftId && !await tx.bidDraft.findFirst({ where: { id: row.bidDraftId, stage: 'drafting' }, select: { id: true } })) throw new DaoAnalysisError('draft_locked');
    await tx.daoAnalysis.update({ where: { id: row.id }, data: { status: 'analyzing', metricsJson: JSON.stringify({ ...metrics, lease: { owner, expiresAt: Date.now() + LEASE_MS } }) } });
    return { index: metrics.nextBatch, batch: batches[metrics.nextBatch], pages, reservedUnits: metrics.reservedUnits };
  });

  let answer: GatewayAnswer | null = null, failure: GatewayError['code'] | 'quota' | null = null;
  if (work && options.useModel) {
    try {
      const units = Math.floor(work.index / BATCHES_PER_UNIT) + 1;
      if (options.reserve && work.reservedUnits < units) {
        if (!await options.reserve()) failure = 'quota';
        // Saved before the call: a failure of the Gateway, however often repeated, costs nothing more.
        else await withCompanyScope(db, scope.companyId, async tx => {
          const { metrics } = await lockAnalysis(tx, scope.companyId, scope.id);
          await tx.daoAnalysis.update({ where: { id: scope.id }, data: { metricsJson: JSON.stringify({ ...metrics, reservedUnits: units }) } });
        });
      }
      if (!failure) answer = await (options.ask ?? gatewayChat)(selectionPrompt(work.batch), MAX_ANSWER_TOKENS);
    }
    catch (error) { failure = error instanceof GatewayError ? error.code : 'unavailable'; }
  }

  return withCompanyScope(db, scope.companyId, async tx => {
    const { row, requirements, metrics, pages } = await lockAnalysis(tx, scope.companyId, scope.id);
    // Finished already, or the lease expired and another call took over: this answer is dropped.
    if (!work || metrics.lease?.owner !== owner) return viewAnalysis(row);
    if (failure) {
      return viewAnalysis(await tx.daoAnalysis.update({ where: { id: row.id }, data: { errorCode: failure, metricsJson: JSON.stringify({ ...metrics, lease: null, gatewayFailures: metrics.gatewayFailures + 1 }) } }));
    }
    await lockDraft(tx, scope.companyId, row.bidDraftId);
    const selection = answer ? readSelection(answer.text, work.batch.length) : null;
    const added = requirementsOf(work.batch, selection, work.pages);
    const done = work.index + 1 >= passageBatches(pages).length;
    const next: AnalysisMetrics = {
      ...metrics, lease: null, revision: metrics.revision + 1, nextBatch: work.index + 1,
      modelCalls: metrics.modelCalls + (answer ? 1 : 0), modelMs: metrics.modelMs + (answer?.elapsedMs ?? 0), slowestCallMs: Math.max(metrics.slowestCallMs, answer?.elapsedMs ?? 0),
      promptTokens: metrics.promptTokens + (answer?.promptTokens ?? 0), completionTokens: metrics.completionTokens + (answer?.completionTokens ?? 0),
      invalidAnswers: metrics.invalidAnswers + (answer && !selection ? 1 : 0), ruleOnlyBatches: metrics.ruleOnlyBatches + (answer ? 0 : 1),
    };
    const updated = await tx.daoAnalysis.update({ where: { id: row.id }, data: {
      status: done ? 'review' : 'analyzing', errorCode: null, requirementsJson: JSON.stringify([...requirements, ...added]), metricsJson: JSON.stringify(next),
      ...(answer ? { engine: 'dsig-gateway', model: answer.model } : row.engine ? {} : { engine: 'rules' }),
    } });
    if (done) await recordAudit(tx, { companyId: scope.companyId, actorId: scope.userId, entityType: 'dao_analysis', entityId: row.id, action: 'dao.analysed', details: { requirements: requirements.length + added.length, modelCalls: next.modelCalls, invalidAnswers: next.invalidAnswers } });
    return viewAnalysis(updated);
  });
}

export const requirementChangeSchema = z.object({
  id: z.string().min(1).max(100),
  review: z.enum(['pending', 'validated', 'rejected']).optional(),
  title: z.string().trim().min(1).max(500).optional(),
  section: z.enum(['administrative', 'technical', 'financial']).optional(),
  mandatory: z.enum(['yes', 'no', 'unknown']).optional(),
  compliance: z.enum(['met', 'unmet', 'unknown']).optional(),
  evidence: z.object({ kind: z.enum(['knowledge', 'vault']), id: z.string().min(1).max(200) }).strict().nullable().optional(),
  note: z.string().trim().max(1000).optional(),
}).strict();
export const manualRequirementSchema = z.object({
  title: z.string().trim().min(1).max(500), section: z.enum(['administrative', 'technical', 'financial']), mandatory: z.enum(['yes', 'no', 'unknown']),
  page: z.number().int().positive(), quote: z.string().trim().min(1).max(1500),
}).strict();

async function resolveEvidence(tx: TenantTx, companyId: string, evidence: { kind: 'knowledge' | 'vault'; id: string }) {
  const found = evidence.kind === 'knowledge'
    ? (await tx.knowledgeContent.findFirst({ where: { id: evidence.id, companyId, approved: true }, select: { title: true } }))?.title
    : (await tx.vaultDocument.findFirst({ where: { id: evidence.id, companyId, archivedAt: null }, select: { label: true } }))?.label;
  if (found === undefined) throw new DaoAnalysisError('evidence_not_found');
  return { ...evidence, label: found };
}

/** Human decisions. `revision` is the one the person had on screen. */
export async function reviewRequirements(tx: TenantTx, input: { companyId: string; userId: string; id: string; revision: number; changes: readonly z.infer<typeof requirementChangeSchema>[]; add?: z.infer<typeof manualRequirementSchema> }) {
  const { row, pages, requirements, metrics } = await lockAnalysis(tx, input.companyId, input.id);
  if (metrics.revision !== input.revision) throw new DaoAnalysisError('conflict');
  await lockDraft(tx, input.companyId, row.bidDraftId);
  const now = new Date().toISOString(), byId = new Map(requirements.map(item => [item.id, item]));
  const characters: { requirementId: string; from: string; to: string }[] = [];
  for (const { id, evidence, review, ...fields } of input.changes) {
    const item = byId.get(id);
    if (!item) throw new DaoAnalysisError('unknown_requirement');
    const next = { ...item, ...fields };
    if (review && review !== item.review) Object.assign(next, { review, reviewedBy: review === 'pending' ? null : input.userId, reviewedAt: review === 'pending' ? null : now });
    if (next.mandatory !== item.mandatory) characters.push({ requirementId: id, from: item.mandatory, to: next.mandatory });
    if (evidence !== undefined) next.evidence = evidence ? await resolveEvidence(tx, input.companyId, evidence) : null;
    if ((fields.compliance || evidence) && next.review !== 'validated') throw new DaoAnalysisError('not_validated');
    byId.set(id, next);
  }
  if (input.add) {
    const page = pages.find(item => item.page === input.add?.page);
    // A page that could not be read leaves nothing to compare with: the requirement says so.
    const compared = Boolean(page?.text.trim());
    if ((!unreadFile(metrics) && !page) || (compared && !flatText(page!.text).includes(flatText(input.add.quote)))) throw new DaoAnalysisError('quote_not_found');
    const id = randomUUID();
    byId.set(id, { ...input.add, id, compared, origin: 'manual', review: 'validated', reviewedBy: input.userId, reviewedAt: now, compliance: 'unknown', evidence: null, note: '' });
  }
  const next = [...byId.values()];
  const updated = await tx.daoAnalysis.update({ where: { id: row.id }, data: { requirementsJson: JSON.stringify(next), metricsJson: JSON.stringify({ ...metrics, revision: metrics.revision + 1 }) } });
  await recordAudit(tx, { companyId: input.companyId, actorId: input.userId, entityType: 'dao_analysis', entityId: row.id, action: 'dao.reviewed', details: {
    validated: input.changes.filter(change => change.review === 'validated').length, rejected: input.changes.filter(change => change.review === 'rejected').length,
    complianceChanges: input.changes.filter(change => change.compliance !== undefined || change.evidence !== undefined).length, added: input.add ? 1 : 0,
  } });
  // Making a requirement optional removes a blocking point: each change is traced on its own.
  for (const details of characters) await recordAudit(tx, { companyId: input.companyId, actorId: input.userId, entityType: 'dao_analysis', entityId: row.id, action: 'dao.mandatory_changed', details });
  return viewAnalysis(updated);
}

/**
 * Without the reading service, a person pastes the text of a page. It is searched at once
 * with the word rules, and every quote taken from it is compared word for word.
 */
export async function pastePage(tx: TenantTx, input: { companyId: string; userId: string; id: string; page: number; text: string }) {
  const { row, pages, requirements, metrics } = await lockAnalysis(tx, input.companyId, input.id);
  await lockDraft(tx, input.companyId, row.bidDraftId);
  if (!unreadFile(metrics)) throw new DaoAnalysisError('read_automatically');
  // A pasted text can be corrected until someone has decided on what was found in it.
  if (pages.some(item => item.page === input.page) && requirements.some(item => item.page === input.page && item.compared && item.review !== 'pending')) throw new DaoAnalysisError('page_reviewed');
  const added: AnalysisPage = { page: input.page, part: 0, text: input.text.replaceAll('\u0000', ''), method: 'pasted', confidence: null, reason: null };
  const next = [...pages.filter(item => item.page !== input.page), added].sort((a, b) => a.page - b.page);
  const found = passageBatches([added]).flatMap(batch => requirementsOf(batch, null, next));
  const kept = requirements.filter(item => item.page !== input.page || item.review !== 'pending');
  const updated = await tx.daoAnalysis.update({ where: { id: row.id }, data: {
    pagesJson: JSON.stringify(next), requirementsJson: JSON.stringify([...kept, ...found]), engine: 'rules',
    metricsJson: JSON.stringify({ ...metrics, revision: metrics.revision + 1, nextBatch: passageBatches(next).length }),
  } });
  await recordAudit(tx, { companyId: input.companyId, actorId: input.userId, entityType: 'dao_analysis', entityId: row.id, action: 'dao.page_pasted', details: { page: input.page, characters: added.text.length, requirements: found.length } });
  return viewAnalysis(updated);
}

export async function readPage(tx: TenantTx, companyId: string, id: string, number: number) {
  const row = await tx.daoAnalysis.findFirst({ where: { id, companyId } });
  const content = row && read(row), page = content?.pages.find(item => item.page === number);
  if (!content || !page) throw new DaoAnalysisError('not_found');
  // The rules only propose a nature and a character. Nothing is added until a person decides.
  const remaining = remainingPassages(page, content.requirements).map(text => ({ text, title: titleOf(text), section: ruleSection(text), mandatory: ruleReading(text).mandatory }));
  return { page: page.page, text: page.text, remaining };
}

/** What may prove a requirement: approved company texts and, for the roles that read it, the vault. */
export async function listEvidence(tx: TenantTx, companyId: string, withVault: boolean) {
  const knowledge = await tx.knowledgeContent.findMany({ where: { companyId, approved: true }, orderBy: { title: 'asc' }, take: 500, select: { id: true, title: true } });
  const vault = withVault ? await tx.vaultDocument.findMany({ where: { companyId, archivedAt: null }, orderBy: { label: 'asc' }, take: 500, select: { id: true, label: true, expiresOn: true } }) : [];
  return { knowledge, vault };
}

/**
 * Attaches an analysis received without a bid. Never moved nor detached afterwards: the
 * sections of the memoir may quote its requirements.
 */
export async function attachAnalysis(tx: TenantTx, input: { companyId: string; userId: string; id: string; revision: number; bidDraftId: string }) {
  const { row, metrics } = await lockAnalysis(tx, input.companyId, input.id);
  if (row.bidDraftId) throw new DaoAnalysisError('already_attached');
  if (metrics.revision !== input.revision) throw new DaoAnalysisError('conflict');
  await lockDraft(tx, input.companyId, input.bidDraftId);
  const updated = await tx.daoAnalysis.update({ where: { id: row.id }, data: { bidDraftId: input.bidDraftId, metricsJson: JSON.stringify({ ...metrics, revision: metrics.revision + 1 }) } });
  await recordAudit(tx, { companyId: input.companyId, actorId: input.userId, entityType: 'dao_analysis', entityId: row.id, action: 'dao.attached', details: { bidDraftId: input.bidDraftId } });
  return viewAnalysis(updated);
}

export async function deleteAnalysis(tx: TenantTx, input: { companyId: string; userId: string; id: string }) {
  const { row } = await lockAnalysis(tx, input.companyId, input.id);
  await lockDraft(tx, input.companyId, row.bidDraftId);
  await tx.daoAnalysis.delete({ where: { id: row.id } });
  await recordAudit(tx, { companyId: input.companyId, actorId: input.userId, entityType: 'dao_analysis', entityId: input.id, action: 'dao.deleted' });
}
