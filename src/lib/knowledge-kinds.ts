export const knowledgeKinds = ['reference', 'methodology', 'human_means', 'material_means', 'certification', 'company'] as const;
export type KnowledgeKind = (typeof knowledgeKinds)[number];
export const knowledgeKindLabels: Record<KnowledgeKind, string> = {
  reference: 'Marché exécuté', methodology: 'Méthode de travail', human_means: 'Personnel', material_means: 'Matériel',
  certification: 'Certification ou agrément', company: 'Présentation de l’entreprise',
};
