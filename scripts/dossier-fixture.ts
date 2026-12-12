import { createHash } from 'node:crypto';
import { factoryInputSchema } from '../src/lib/document-factory/input';

// Synthetic content, long enough to exercise page breaks, lists and tables.
const section = (key: string, title: string, body: string, validated = true) => ({ key, title, body, validated, version: 2, unverified: [] as string[] });
export const pieceBytes = Buffer.from('%PDF-1.4\n% piece de demonstration\n%%EOF\n');
const piece = (index: number, kind: string, label: string) => ({
  documentId: `d${index}`, versionId: `v${index}`, version: 1, keyId: 'k', kind, label, fileName: 'piece.pdf', sha256: createHash('sha256').update(pieceBytes).digest('hex'), sizeBytes: pieceBytes.length, expiresOn: '2027-06-30', validity: 'valid',
});

export const dossierFixture = (approved: boolean) => factoryInputSchema.parse({
  requestedAt: '2026-12-12T09:00:00.000Z',
  company: { legalName: 'Entreprise de démonstration SARL', country: 'GN' },
  bid: { id: 'bid-1', title: 'Réseau informatique du siège', stage: approved ? 'approved' : 'drafting', version: 7, approvedVersion: approved ? 7 : null, approvedAt: approved ? '2026-12-11T16:20:00.000Z' : null },
  tender: { title: 'Fourniture, installation et mise en service du réseau informatique du siège et des agences régionales', issuer: 'Autorité contractante de démonstration', reference: 'AO-DEMO-2026-014', deadlineAt: '2027-01-15T10:00:00.000Z', demo: true },
  sections: [
    section('understanding', 'Compréhension du besoin', 'Le projet porte sur le remplacement complet du réseau local du siège et le raccordement de **quatre agences régionales**. Les équipements actuels ne permettent plus de séparer les usages administratifs, la téléphonie et l’accès des visiteurs.\n\nNous retenons trois enjeux :\n- assurer la continuité du service pendant les travaux ;\n- livrer une installation documentée, que les équipes internes pourront exploiter seules ;\n- protéger les données échangées entre les sites.'),
    section('methodology', 'Méthodologie', '## Phase 1 — Étude détaillée\nNous relevons l’existant sur chaque site et remettons un dossier d’exécution comprenant les plans de câblage, le plan d’adressage et le calendrier des coupures. Aucun travail ne commence avant sa validation écrite.\n\n## Phase 2 — Déploiement\n1. Préparation et configuration des équipements en atelier.\n2. Pose du câblage en dehors des heures de bureau.\n3. Bascule site par site, avec retour arrière possible pendant quarante-huit heures.\n\n## Phase 3 — Recette et transfert\nChaque lien est mesuré et consigné dans un rapport. La recette est prononcée avec le maître d’ouvrage sur la base d’un cahier de tests partagé avant le démarrage.\n\n### Gestion des risques\nUn point hebdomadaire réunit le chef de projet et le représentant du maître d’ouvrage. Les écarts de délai y sont traités avec une action, un responsable et une date.'),
    section('schedule', 'Planning', 'Le calendrier est exprimé en semaines à compter de l’ordre de service.\n\n| Étape | Début | Fin | Livrable |\n|---|---|---|---|\n| Étude détaillée | S1 | S3 | Dossier d’exécution |\n| Approvisionnement | S3 | S7 | Bordereaux de livraison |\n| Déploiement du siège | S8 | S11 | Rapport de mesures |\n| Déploiement des agences | S12 | S15 | Rapports de mesures |\n| Recette et formation | S16 | S17 | Procès-verbal de recette |'),
    section('human_means', 'Moyens humains', 'L’équipe proposée comprend un chef de projet, deux ingénieurs réseau et quatre techniciens câbleurs. Le chef de projet est l’interlocuteur unique du maître d’ouvrage pendant toute la durée du marché.', approved),
    section('references', 'Références', 'Les attestations de bonne exécution jointes au dossier décrivent des prestations de même nature. Elles figurent parmi les pièces administratives.'),
  ],
  missingSections: approved ? [] : ['Moyens matériels'],
  requirements: [
    { title: 'Attestation fiscale en cours de validité', quote: 'Le soumissionnaire fournit une attestation fiscale en cours de validité à la date limite de remise des offres.', page: 12, mandatory: 'yes', validated: true, answeredIn: [], compliance: 'met', evidence: 'Quitus fiscal 4e trimestre' },
    { title: 'Continuité du service', quote: 'Les interventions sont réalisées sans interruption du service aux heures ouvrées. Le soumissionnaire décrit les mesures prévues en cas d’incident pendant la bascule.', page: 27, mandatory: 'yes', validated: true, answeredIn: ['Compréhension du besoin', 'Méthodologie'], compliance: 'met' },
    { title: 'Formation des administrateurs', quote: 'Une session de formation est organisée au bénéfice des administrateurs du réseau.', page: 31, mandatory: 'unknown', validated: approved, answeredIn: ['Planning'], compliance: approved ? 'met' : 'unknown' },
  ],
  schedule: {
    companyName: 'Entreprise de démonstration SARL', title: 'Offre de base', tenderTitle: 'Fourniture, installation et mise en service du réseau informatique', currency: 'GNF', version: 3, issuedOn: '2026-12-10', validated: approved, discountBasisPoints: 250,
    taxes: [{ id: 't1', label: 'Taxe de démonstration', rateBasisPoints: 1800 }],
    lines: [
      { id: 'l1', reference: 'R-01', designation: 'Câble cuivre catégorie 6A, fourniture et pose sous goulotte', unit: 'ml', quantity: '1250.5', unitPriceMinor: '18750', discountBasisPoints: 0 },
      { id: 'l2', reference: 'R-02', designation: 'Commutateur 48 ports administrable, garantie trois ans', unit: 'u', quantity: '4', unitPriceMinor: '12500000', discountBasisPoints: 500 },
      { id: 'l3', reference: 'R-03', designation: 'Configuration, recette et transfert de compétences', unit: 'jour', quantity: '7.25', unitPriceMinor: '3333333', discountBasisPoints: 0 },
    ],
  },
  letter: approved ? { signatoryName: 'Nom de démonstration', signatoryRole: 'Gérant', place: 'Conakry', validityDays: 90 } : { signatoryName: '', signatoryRole: '', place: 'Conakry', validityDays: null },
  pieces: [piece(1, 'rccm', 'Registre du commerce'), piece(2, 'attestation_fiscale', 'Quitus fiscal 4e trimestre')],
});
