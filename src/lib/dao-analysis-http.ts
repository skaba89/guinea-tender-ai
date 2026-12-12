import { DaoAnalysisError } from './dao-analysis';
import { HttpError } from './tenant-route';

const answers = {
  not_found: [404, 'Analyse introuvable ou supprimée.'],
  conflict: [409, 'L’analyse a changé entre-temps. Elle vient d’être actualisée : vérifiez puis recommencez.'],
  draft_not_found: [404, 'Candidature introuvable.'],
  draft_locked: [409, 'La candidature n’est plus en rédaction. Renvoyez-la en rédaction pour modifier ses exigences.'],
  duplicate_file: [409, 'Ce fichier fait déjà partie de l’analyse.'],
  too_many_pages: [413, 'Le dossier dépasse 300 pages.'],
  unknown_requirement: [409, 'Cette exigence n’existe plus. Actualisez la page.'],
  quote_not_found: [422, 'Cette citation ne figure pas mot pour mot dans la page indiquée.'],
  evidence_not_found: [422, 'Ce justificatif n’est plus disponible ou n’est plus approuvé.'],
  not_validated: [422, 'Validez d’abord l’exigence avant d’indiquer votre conformité.'],
  read_automatically: [409, 'Ce dossier a été lu automatiquement : ses pages ne se remplacent pas.'],
  page_reviewed: [409, 'Vous avez déjà validé ou écarté des exigences de cette page. Revenez sur ces décisions pour remplacer son texte.'],
  already_attached: [409, 'Cette analyse est déjà rattachée à une candidature.'],
  busy: [409, 'Une analyse est déjà en cours sur ce document.'],
} as const;

export function daoFailure<T>(work: Promise<T>) {
  return work.catch(error => {
    if (!(error instanceof DaoAnalysisError)) throw error;
    const [status, message] = answers[error.code];
    throw new HttpError(status, message, { code: error.code });
  });
}
