export const roleLabels: Record<string, string> = { owner: 'Propriétaire', approver: 'Approbateur', member: 'Membre', viewer: 'Lecteur' };
export const roleDescriptions: Record<string, string> = {
  owner: 'Tous les droits : membres, candidatures, pièces, finances et abonnement.',
  approver: 'Relit et approuve les candidatures préparées par d’autres.',
  member: 'Prépare les candidatures, les pièces et les offres financières.',
  viewer: 'Consulte les candidatures, sans les pièces administratives ni les coûts.',
};
export const stageLabels: Record<string, string> = { discovered: 'Repérée', qualified: 'Qualifiée', drafting: 'En rédaction', in_review: 'En revue', approved: 'Approuvée en interne', archived: 'Archivée' };
export const taskLabels: Record<string, string> = { todo: 'À faire', in_progress: 'En cours', done: 'Terminée', cancelled: 'Annulée' };

/** Calendar day (YYYY-MM-DD) without any time zone shift. */
export const formatDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', dateStyle: 'medium' });
export const formatInstant = (value: string) => `${new Date(value).toLocaleString('fr-FR', { timeZone: 'Africa/Conakry', dateStyle: 'medium', timeStyle: 'short' })} (Conakry)`;

export const planLabels: Record<string, string> = { starter: 'Starter', business: 'Business', enterprise: 'Enterprise' };

/** Amounts arrive as decimal strings and stay integers: GNF has no minor unit. */
export const formatAmount = (amountMinor: string, currency: string) => `${BigInt(amountMinor).toLocaleString('fr-FR')} ${currency}`;
