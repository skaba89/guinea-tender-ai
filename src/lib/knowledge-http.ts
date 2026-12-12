import { KnowledgeError } from './knowledge-library';
import { HttpError } from './tenant-route';

const answers = {
  not_found: [404, 'Contenu introuvable.'],
  conflict: [409, 'Ce contenu a été modifié entre-temps. Actualisez la page.'],
  evidence_not_found: [422, 'Le justificatif choisi n’existe plus dans le coffre-fort.'],
  same_person: [403, 'L’auteur d’un contenu ne peut pas l’approuver lui-même.'],
  evidence_missing: [422, 'Aucun justificatif : confirmez l’approbation sans pièce.'],
  approved: [409, 'Retirez d’abord l’approbation de ce contenu.'],
} as const;

export function knowledgeFailure<T>(work: Promise<T>) {
  return work.catch(error => {
    if (!(error instanceof KnowledgeError)) throw error;
    const [status, message] = answers[error.code];
    throw new HttpError(status, message, { code: error.code });
  });
}
