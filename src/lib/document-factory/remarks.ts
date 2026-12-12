import type { Preparation } from '@/components/documents/types';

/** What the page shows before any export. Approving a bid does not check its sections or its offer: say it here. */
export function remarks({ bid, sections, missingSections, requirements }: Preparation, offerStatus: string | undefined) {
  const drafts = sections.filter(section => !section.validated), claims = sections.reduce((total, section) => total + section.unverified.length, 0);
  return [
    ...(bid.stage === 'approved' ? [] : ['Candidature non approuvée : tous les documents porteront la mention « Brouillon ».']),
    ...(missingSections.length ? [`Mémoire, sections ${bid.stage === 'approved' ? 'absentes' : 'à rédiger'} : ${missingSections.join(', ')}.`] : []),
    ...(drafts.length ? [`Mémoire, sections non validées : ${drafts.map(section => section.title).join(', ')}. Elles ne seront pas dans le dossier complet ; le mémoire portera la mention « Brouillon ».`] : []),
    ...(claims ? [`Mémoire : ${claims} affirmation(s) sans source, listée(s) ci-dessous.`] : []),
    ...(requirements.total === 0 ? ['Aucune exigence du DAO : pas de matrice de conformité.'] : []),
    ...(requirements.total > requirements.validated ? [`${requirements.total - requirements.validated} exigence(s) non relue(s).`] : []),
    ...(requirements.unmet ? [`${requirements.unmet} exigence(s) non conforme(s).`] : []),
    ...(requirements.undecided ? [`Conformité à déterminer pour ${requirements.undecided} exigence(s).`] : []),
    ...(requirements.unanswered ? [`${requirements.unanswered} exigence(s) non citée(s) dans le mémoire.`] : []),
    ...(offerStatus === undefined ? ['Aucune offre financière choisie.'] : offerStatus === 'validated' ? [] : ['Offre financière encore en brouillon : l’offre, le BPU, le DQE et la lettre porteront la mention « Brouillon ».']),
  ];
}
