import { z } from 'zod';
import { BidSectionError, listSections, memoirSections } from './bid-sections';
import { HttpError } from './tenant-route';
import type { TenantTx } from './tenant-scope';

const requirements = z.array(z.object({
  id: z.string(), title: z.string(), section: z.string(), mandatory: z.string(), page: z.number(), quote: z.string(), review: z.string(),
  compliance: z.string(), evidence: z.object({ label: z.string() }).nullable(),
}));

/** Everything the memoir editor needs for one bid: sections, validated requirements, approved texts. */
export async function readMemoir(tx: TenantTx, companyId: string, bidDraftId: string) {
  const draft = await tx.bidDraft.findFirst({ where: { id: bidDraftId, companyId }, select: { id: true, title: true, stage: true } });
  if (!draft) throw new BidSectionError('draft_not_found');
  const stored = new Map((await listSections(tx, companyId, bidDraftId)).map(section => [section.sectionKey, section]));
  const analyses = await tx.daoAnalysis.findMany({ where: { companyId, bidDraftId }, orderBy: { createdAt: 'asc' }, select: { id: true, fileName: true, requirementsJson: true } });
  const people = [...new Set([...stored.values()].flatMap(section => [section.updatedBy, section.validatedBy]).filter((id): id is string => id !== null))];
  const names = new Map((await tx.user.findMany({ where: { id: { in: people } }, select: { id: true, name: true, email: true } })).map(user => [user.id, user.name || user.email]));
  const known = new Set<string>(memoirSections.map(section => section.key));
  return {
    draft,
    sections: [
      ...memoirSections.map(({ key, title }) => stored.get(key) ?? { sectionKey: key, title, body: '', citations: [], unverified: [], status: 'empty', version: 0, updatedBy: null, updatedAt: null, validatedBy: null, validatedAt: null }),
      // Sections written elsewhere, for example offline, are shown after the eight usual ones.
      ...[...stored.values()].filter(section => !known.has(section.sectionKey)),
    ].map(({ sectionKey, title, body, citations, unverified, status, version, updatedBy, updatedAt, validatedBy, validatedAt }) => ({
      sectionKey, title, body, citations, unverified, status, version, updatedAt, validatedAt,
      updatedBy: updatedBy && (names.get(updatedBy) ?? 'Ancien membre'), validatedBy: validatedBy && (names.get(validatedBy) ?? 'Ancien membre'),
    })),
    requirements: analyses.flatMap(analysis => requirements.parse(JSON.parse(analysis.requirementsJson)).filter(item => item.review === 'validated').map(item => ({
      analysisId: analysis.id, fileName: analysis.fileName, id: item.id, title: item.title, section: item.section, mandatory: item.mandatory,
      page: item.page, quote: item.quote, compliance: item.compliance, evidence: item.evidence?.label ?? null,
    }))),
    contents: await tx.knowledgeContent.findMany({ where: { companyId, approved: true }, orderBy: { title: 'asc' }, take: 300, select: { id: true, title: true, text: true, kind: true } }),
  };
}
export type Memoir = Awaited<ReturnType<typeof readMemoir>>;

const answers = {
  draft_not_found: [404, 'Candidature introuvable.'],
  draft_locked: [409, 'La candidature n’est plus en rédaction. Renvoyez-la en rédaction pour modifier son mémoire.'],
  invalid_citation: [422, 'Une source citée n’est plus approuvée, ou l’extrait ne correspond plus à son texte. Retirez-la puis enregistrez.'],
  section_not_found: [404, 'Enregistrez d’abord cette section.'],
  unverified_claims: [422, 'Une source citée a été retirée ou modifiée depuis l’enregistrement. Retirez-la de la section, puis enregistrez.'],
  empty_section: [422, 'Une section vide ne peut pas être validée.'],
} as const;

export function memoirFailure<T>(work: Promise<T>) {
  return work.catch(error => {
    if (!(error instanceof BidSectionError)) throw error;
    const [status, message] = answers[error.code];
    throw new HttpError(status, message, { code: error.code });
  });
}

/** A version conflict is an answer of saveBidSection, not an error: the server text is sent back for comparison. */
export function rejectConflict<T extends { conflict: boolean }>(result: T) {
  if (result.conflict) throw new HttpError(409, 'Cette section a été modifiée entre-temps par une autre personne.', { code: 'version_conflict', ...('server' in result ? { server: result.server } : {}) });
  return result;
}
