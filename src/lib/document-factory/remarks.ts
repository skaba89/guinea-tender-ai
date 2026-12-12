import type { Preparation } from '@/components/documents/types';
import { evaluateCompliance } from '../compliance';
import { plural } from '../plural';

type Requirement = { validated: boolean; mandatory: 'yes' | 'no' | 'unknown'; compliance: 'met' | 'unmet' | 'unknown'; evidence: string | null; answeredIn: string[] };
/**
 * Same counts as the compliance page: only the requirements read by a person have a decision.
 * "Not stated" counts as mandatory until a person decides otherwise.
 */
export function requirementTotals(requirements: readonly Requirement[]) {
  const reviewed = requirements.filter(item => item.validated);
  const { blockers, pending } = evaluateCompliance(reviewed.map((item, index) => ({ id: String(index), mandatory: item.mandatory !== 'no', status: item.compliance, evidenceId: item.evidence ?? undefined })));
  return { total: requirements.length, validated: reviewed.length, unmet: blockers.length, toJustify: pending.length, unanswered: reviewed.filter(item => item.mandatory !== 'no' && !item.answeredIn.length).length };
}

export const missingLetterFields = (letter: { signatoryName: string; signatoryRole: string; place: string }) => [
  ...(letter.signatoryName.trim() ? [] : ['nom du signataire']), ...(letter.signatoryRole.trim() ? [] : ['qualité du signataire']), ...(letter.place.trim() ? [] : ['lieu de signature']),
];

/** What the page shows before any export. Approving a bid does not check its sections or its offer: say it here. */
export function remarks({ bid, sections, missingSections, requirements }: Preparation, offerStatus: string | undefined, letter: Parameters<typeof missingLetterFields>[0]) {
  const drafts = sections.filter(section => !section.validated), claims = sections.reduce((total, section) => total + section.unverified.length, 0), blanks = missingLetterFields(letter);
  const unread = requirements.total - requirements.validated;
  return [
    ...(bid.stage === 'approved' ? [] : ['Candidature non approuvée : tous les documents porteront la mention « Brouillon ».']),
    ...(blanks.length ? [`Lettre de soumission, à compléter : ${blanks.join(', ')}. Elle portera la mention « Brouillon ».`] : []),
    ...(missingSections.length ? [`Mémoire, sections ${bid.stage === 'approved' ? 'absentes' : 'à rédiger'} : ${missingSections.join(', ')}.`] : []),
    ...(drafts.length ? [`Mémoire, sections non validées : ${drafts.map(section => section.title).join(', ')}. Elles ne seront pas dans le dossier complet ; le mémoire portera la mention « Brouillon ».`] : []),
    ...(claims ? [`Mémoire : ${plural(claims, 'affirmation')} sans source, à lire ci-dessous.`] : []),
    ...(requirements.total === 0 ? ['Aucune exigence du DAO : pas de matrice de conformité.'] : []),
    ...(unread ? [`${plural(unread, 'exigence relevée non relue', 'exigences relevées non relues')} : la matrice portera la mention « Brouillon ».`] : []),
    ...(requirements.unmet ? [`${plural(requirements.unmet, 'exigence obligatoire non conforme', 'exigences obligatoires non conformes')}.`] : []),
    ...(requirements.toJustify ? [`${plural(requirements.toJustify, 'exigence validée', 'exigences validées')} à déterminer ou à justifier.`] : []),
    ...(requirements.unanswered ? [`${plural(requirements.unanswered, 'exigence validée n’est citée', 'exigences validées ne sont citées')} par aucune section du mémoire.`] : []),
    ...(offerStatus === undefined ? ['Aucune offre financière choisie.'] : offerStatus === 'validated' ? [] : ['Offre financière encore en brouillon : l’offre, le BPU, le DQE et la lettre porteront la mention « Brouillon ».']),
  ];
}

/** Outside the drafting stage nothing can be corrected: how to get back to it. */
export function correctionPath({ bid, sections, missingSections }: Preparation, offerStatus: string | undefined) {
  if (bid.stage === 'drafting' || !missingSections.length && sections.every(section => section.validated) && (offerStatus === undefined || offerStatus === 'validated')) return null;
  const back = bid.stage === 'approved' ? 'La candidature est approuvée, donc figée. Pour corriger : rouvrez-la' : 'La candidature est en revue, donc figée. Pour corriger : faites-la renvoyer en rédaction par la personne qui la relit';
  return `${back}, faites valider les sections et l’offre, puis demandez une nouvelle revue. Une autre personne que l’auteur et que le demandeur de la revue doit ${bid.stage === 'approved' ? 'l’approuver de nouveau' : 'l’approuver'}.`;
}
