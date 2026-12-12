// Shared by the server, the worker and the page: no server-only import here.
import type { fileTypes } from '../file-type';

type Extension = Extract<keyof typeof fileTypes, 'pdf' | 'docx' | 'xlsx'> | 'zip';
export const documentKinds = {
  memoir_docx: { label: 'Mémoire technique', extension: 'docx' },
  memoir_pdf: { label: 'Mémoire technique', extension: 'pdf' },
  letter_docx: { label: 'Lettre de soumission', extension: 'docx' },
  letter_pdf: { label: 'Lettre de soumission', extension: 'pdf' },
  compliance_xlsx: { label: 'Matrice de conformité', extension: 'xlsx' },
  compliance_pdf: { label: 'Matrice de conformité', extension: 'pdf' },
  offer_pdf: { label: 'Offre financière', extension: 'pdf' },
  dossier_zip: { label: 'Dossier complet', extension: 'zip' },
} as const satisfies Record<string, { label: string; extension: Extension }>;
export type DocumentKind = keyof typeof documentKinds;
export const documentKindIds = Object.keys(documentKinds) as [DocumentKind, ...DocumentKind[]];

export const jobStatuses = { queued: 'En attente', running: 'En cours', ready: 'Prêt', failed: 'Échec', cancelled: 'Annulé', expired: 'Expiré' } as const;
export type JobStatus = keyof typeof jobStatuses;

export const jobErrors: Record<string, string> = {
  renderer_unavailable: 'Le moteur PDF ne répond pas. Relancez plus tard.',
  render_timeout: 'La mise en page a dépassé le temps autorisé.',
  render_too_large: 'Le document est trop volumineux pour la mise en page PDF : aucun fichier n’a été produit. Réduisez les textes ou les tableaux puis refaites la demande, ou choisissez Word ou Excel.',
  render_failed: 'La mise en page PDF a échoué.',
  piece_unreadable: 'Une pièce du coffre ne peut pas être ouverte : son intégrité n’est pas garantie.',
  worker_lost: 'La production s’est interrompue plusieurs fois.',
  too_large: 'Le dossier dépasse la taille autorisée.',
  internal: 'La production a échoué.',
};

export const MAX_DOSSIER_PIECES_BYTES = 45 * 1024 * 1024;
export const OUTPUT_RETENTION_DAYS = 30;
