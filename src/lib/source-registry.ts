// Decisions on public sources. Reasons and evidence: docs/SOURCE_GOVERNANCE.md.
// A source is collected only when its publisher clearly allows automated access and
// commercial reuse; every other source stays disabled.

export const publisherSources = {
  'world-bank': {
    name: 'Banque mondiale — avis de passation de marchés',
    homepage: 'https://financesone.worldbank.org/procurement-notice/DS00979',
    authorized: true,
    endpoint: 'https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice',
    note: 'Jeu de données « Procurement Notice » (DS00979), World Bank Group, licence CC BY 4.0. Titres repris tels quels, statuts déduits par Tender360.',
  },
  'dgcmp-guinea': {
    name: 'DGCMP Guinée',
    homepage: 'https://dgcmp.gov.gn/appels-doffres/',
    authorized: false,
    endpoint: null,
    note: 'Le site refuse les accès automatisés (HTTP 403).',
  },
  'armp-guinea': {
    name: 'ARMP Guinée',
    homepage: 'https://www.armpguinee.org/',
    authorized: false,
    endpoint: null,
    note: 'Aucune condition de réutilisation publiée : accord écrit à demander.',
  },
  'jao-guinee': {
    name: 'Journal des appels d’offres (JAO Guinée)',
    homepage: 'https://www.jaoguinee.com/',
    authorized: false,
    endpoint: null,
    note: 'Éditeur privé, aucune licence de réutilisation publiée : accord écrit à demander.',
  },
  afdb: {
    name: 'Banque africaine de développement',
    homepage: 'https://www.afdb.org/en/projects-and-operations/procurement',
    authorized: false,
    endpoint: null,
    note: 'Conditions limitées à un usage personnel et non commercial sans accord écrit.',
  },
} as const;

export type PublisherSourceId = keyof typeof publisherSources;
export const isPublisherSource = (value: string): value is PublisherSourceId => Object.hasOwn(publisherSources, value);
