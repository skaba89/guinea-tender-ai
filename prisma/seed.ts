import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  // Create categories
  const categories = await Promise.all([
    prisma.tenderCategory.upsert({
      where: { name: 'BTP & Infrastructure' },
      update: {},
      create: { name: 'BTP & Infrastructure', color: '#10b981', icon: 'building' },
    }),
    prisma.tenderCategory.upsert({
      where: { name: 'Technologies & IT' },
      update: {},
      create: { name: 'Technologies & IT', color: '#3b82f6', icon: 'cpu' },
    }),
    prisma.tenderCategory.upsert({
      where: { name: 'Santé & Pharmacie' },
      update: {},
      create: { name: 'Santé & Pharmacie', color: '#ef4444', icon: 'heart' },
    }),
    prisma.tenderCategory.upsert({
      where: { name: 'Éducation & Formation' },
      update: {},
      create: { name: 'Éducation & Formation', color: '#f59e0b', icon: 'graduation-cap' },
    }),
    prisma.tenderCategory.upsert({
      where: { name: 'Agriculture' },
      update: {},
      create: { name: 'Agriculture', color: '#84cc16', icon: 'sprout' },
    }),
    prisma.tenderCategory.upsert({
      where: { name: 'Énergie & Mines' },
      update: {},
      create: { name: 'Énergie & Mines', color: '#f97316', icon: 'zap' },
    }),
    prisma.tenderCategory.upsert({
      where: { name: 'Transport & Logistique' },
      update: {},
      create: { name: 'Transport & Logistique', color: '#8b5cf6', icon: 'truck' },
    }),
    prisma.tenderCategory.upsert({
      where: { name: 'Eau & Assainissement' },
      update: {},
      create: { name: 'Eau & Assainissement', color: '#06b6d4', icon: 'droplets' },
    }),
  ])

  // Create monitoring sources
  const source1 = await prisma.monitoringSource.upsert({
    where: { id: 'source-dnmp' },
    update: {},
    create: {
      id: 'source-dnmp',
      name: 'DNMP Guinée',
      url: 'https://dnmp.gov.gn',
      type: 'web',
      isActive: true,
    },
  })

  const source2 = await prisma.monitoringSource.upsert({
    where: { id: 'source-armp' },
    update: {},
    create: {
      id: 'source-armp',
      name: 'ARMP Guinée',
      url: 'https://armp.gov.gn',
      type: 'web',
      isActive: true,
    },
  })

  // Create tenders
  const tendersData = [
    {
      reference: 'AO-2026-001',
      title: 'Construction du pont sur le fleuve Niger à Kouroussa',
      description: 'Le Ministère des Travaux Publics lance un appel d\'offres international pour la construction d\'un pont moderne sur le fleuve Niger reliant les préfectures de Kouroussa et Kankan. Le projet inclut la conception, la construction et l\'entretien pendant 5 ans.',
      organization: 'Ministère des Travaux Publics',
      categoryId: categories[0].id,
      sourceId: source1.id,
      status: 'open',
      region: 'Kankan',
      budget: '15000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-03-01'),
      deadlineDate: new Date('2026-06-15'),
      requirements: 'Expérience minimale de 10 ans dans la construction de ponts. Certification ISO 9001. Références similaires en Afrique de l\'Ouest.',
      contactInfo: 'Direction des Marchés Publics, BP 567 Conakry. Email: marches@travauxpublics.gov.gn',
      aiScore: 0.87,
      aiSummary: 'Projet majeur d\'infrastructure avec budget conséquent. Forte compatibilité avec les entreprises spécialisées en génie civil. Risque modéré lié à la complexité technique.',
      aiRecommendation: 'recommandé',
      aiKeywords: 'pont, infrastructure, fleuve Niger, BTP, génie civil',
    },
    {
      reference: 'AO-2026-002',
      title: 'Fourniture d\'équipements informatiques pour les administrations publiques',
      description: 'Acquisition d\'ordinateurs portables, imprimantes et serveurs pour équiper 50 administrations publiques dans le cadre du programme de digitalisation de l\'État.',
      organization: 'Ministère des Télécoms et de l\'Économie Numérique',
      categoryId: categories[1].id,
      sourceId: source2.id,
      status: 'open',
      region: 'Conakry',
      budget: '5000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-03-15'),
      deadlineDate: new Date('2026-05-20'),
      requirements: 'Certification des équipements. Garantie minimum 3 ans. Service après-vente sur le territoire national.',
      contactInfo: 'Cellule Marchés, MTEN, Conakry. Tel: +224 622 00 00 00',
      aiScore: 0.92,
      aiSummary: 'Marché de fourniture IT avec potentiel de renouvellement. Conditions d\'accès relativement accessibles. Forte probabilité de paiement dans les délais.',
      aiRecommendation: 'fortement_recommandé',
      aiKeywords: 'informatique, digitalisation, équipements IT, serveurs',
      isFavorite: true,
    },
    {
      reference: 'AO-2026-003',
      title: 'Programme de vaccination dans les régions rurales',
      description: 'Mise en œuvre d\'un programme de vaccination couvrant les 5 préfectures les plus reculées du pays. Inclut l\'achat de vaccins, la logistique de chaîne de froid et la formation du personnel de santé.',
      organization: 'Ministère de la Santé',
      categoryId: categories[2].id,
      sourceId: source1.id,
      status: 'open',
      region: 'Nzérékoré',
      budget: '8000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-02-20'),
      deadlineDate: new Date('2026-04-30'),
      requirements: 'Agrément OMS. Expérience en logistique sanitaire en zone tropicale. Capacité de stockage conforme aux normes de chaîne de froid.',
      contactInfo: 'Direction Générale de la Santé, Conakry. Email: dgs@sante.gov.gn',
      aiScore: 0.78,
      aiSummary: 'Projet social à fort impact. Contraintes logistiques importantes. Budget adapté à l\'ampleur du projet. Partenariat possible avec des ONG.',
      aiRecommendation: 'recommandé',
      aiKeywords: 'vaccination, santé publique, logistique, chaîne de froid',
    },
    {
      reference: 'AO-2026-004',
      title: 'Rénovation du réseau d\'adduction d\'eau de Conakry',
      description: 'Réhabilitation de 120 km de canalisations vétustes et construction de 3 stations de pompage dans la zone métropolitaine de Conakry.',
      organization: 'Société des Eaux de Guinée (SEG)',
      categoryId: categories[7].id,
      sourceId: source2.id,
      status: 'open',
      region: 'Conakry',
      budget: '25000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-01-15'),
      deadlineDate: new Date('2026-04-15'),
      requirements: 'Expérience de 15 ans minimum dans les projets d\'eau potable. Certification en hydraulique urbaine. Références en Afrique subsaharienne.',
      contactInfo: 'Direction Technique, SEG, Conakry. Email: marches@seg.gov.gn',
      aiScore: 0.95,
      aiSummary: 'Projet stratégique de première importance. Budget exceptionnel. Fortes exigences techniques mais rentabilité élevée. Délais de paiement généralement respectés.',
      aiRecommendation: 'fortement_recommandé',
      aiKeywords: 'eau potable, adduction, canalisations, station de pompage',
      isFavorite: true,
    },
    {
      reference: 'AO-2026-005',
      title: 'Formation professionnelle des jeunes en technologies numériques',
      description: 'Organisation de sessions de formation en développement web, data science et cybersécurité pour 2000 jeunes dans les 4 régions naturelles du pays.',
      organization: 'Ministère de l\'Enseignement Technique',
      categoryId: categories[3].id,
      sourceId: source1.id,
      status: 'open',
      region: 'Conakry',
      budget: '2000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-03-10'),
      deadlineDate: new Date('2026-05-10'),
      requirements: 'Accréditation en formation professionnelle. Plateforme e-learning. Formateurs certifiés. Taux d\'insertion minimum 60%.',
      contactInfo: 'Cellule Formation, METFP, Conakry. Email: formation@metfp.gov.gn',
      aiScore: 0.83,
      aiSummary: 'Opportunité dans le secteur de la formation. Budget modéré mais projet reproductible. Bonne visibilité médiatique. Facilité d\'exécution.',
      aiRecommendation: 'recommandé',
      aiKeywords: 'formation, numérique, jeunes, e-learning, insertion professionnelle',
    },
    {
      reference: 'AO-2026-006',
      title: 'Aménagement de 500 hectares de périmètres irrigués',
      description: 'Développement de périmètres irrigués dans la région de la Haute-Guinée pour augmenter la production rizicole. Inclut travaux de génie rural et fourniture de motopompes.',
      organization: 'Ministère de l\'Agriculture',
      categoryId: categories[4].id,
      sourceId: source2.id,
      status: 'closed',
      region: 'Kankan',
      budget: '7000000000',
      currency: 'GNF',
      publicationDate: new Date('2025-11-01'),
      deadlineDate: new Date('2026-01-31'),
      requirements: 'Expérience en aménagement hydro-agricole. Études de sol préalables. Approche participative avec les communautés locales.',
      contactInfo: 'Direction Nationale du Génie Rural, Conakry.',
      aiScore: 0.71,
      aiSummary: 'Projet agricole structurant. Contraintes foncières possibles. Saisonnalité à prendre en compte pour la planification.',
      aiRecommendation: 'à_considérer',
      aiKeywords: 'irrigation, riziculture, génie rural, aménagement',
    },
    {
      reference: 'AO-2026-007',
      title: 'Exploration minière dans la zone de Simandou',
      description: 'Études de faisabilité et travaux d\'exploration pour le gisement de fer de Simandou Nord. Le projet comprend des relevés géophysiques, des forages et une étude d\'impact environnemental.',
      organization: 'Ministère des Mines et de la Géologie',
      categoryId: categories[5].id,
      sourceId: source1.id,
      status: 'open',
      region: 'Nzérékoré',
      budget: '30000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-02-01'),
      deadlineDate: new Date('2026-07-01'),
      requirements: 'Certification JORC ou NI 43-101. Expérience en exploration de gisements de fer. Capacité financière minimum 10 milliards GNF.',
      contactInfo: 'Direction des Mines, MMG, Conakry. Email: exploration@mines.gov.gn',
      aiScore: 0.65,
      aiSummary: 'Projet à très fort potentiel mais risque élevé. Investissements considérables requis. Enjeux environnementaux et sociaux majeurs.',
      aiRecommendation: 'à_considérer',
      aiKeywords: 'mines, fer, exploration, Simandou, géophysique',
    },
    {
      reference: 'AO-2026-008',
      title: 'Système de billetterie électronique pour les transports urbains',
      description: 'Conception et déploiement d\'un système de billetterie électronique pour le réseau de bus de Conakry. Inclut les valideurs, les cartes et la plateforme de gestion.',
      organization: 'Office des Transports de Conakry',
      categoryId: categories[6].id,
      sourceId: source2.id,
      status: 'open',
      region: 'Conakry',
      budget: '3000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-03-20'),
      deadlineDate: new Date('2026-06-20'),
      requirements: 'Système validé dans au moins 2 pays africains. Interopérabilité. Maintenance garantie 5 ans.',
      contactInfo: 'Direction Technique, OTC, Conakry. Email: technique@otc.gov.gn',
      aiScore: 0.88,
      aiSummary: 'Projet innovant de smart city. Marché émergent en Afrique de l\'Ouest. Bon équilibre risque/opportunité. Potentiel d\'extension à d\'autres villes.',
      aiRecommendation: 'fortement_recommandé',
      aiKeywords: 'billetterie, transport, smart city, électronique, NFC',
      isFavorite: true,
    },
    {
      reference: 'AO-2026-009',
      title: 'Construction d\'un centre hospitalier régional à Labé',
      description: 'Édification d\'un CHR de 200 lits comprenant les blocs opératoires, l\'imagerie médicale et les services d\'urgence. Le projet inclut l\'équipement médical.',
      organization: 'Ministère de la Santé',
      categoryId: categories[2].id,
      sourceId: source1.id,
      status: 'expiring_soon',
      region: 'Labé',
      budget: '12000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-01-01'),
      deadlineDate: new Date('2026-03-25'),
      requirements: 'Certification en construction hospitalière. Normes OMS. Équipements certifiés CE. Délai de réalisation 24 mois.',
      contactInfo: 'Direction des Infrastructures Sanitaires, Conakry.',
      aiScore: 0.74,
      aiSummary: 'Projet social à fort impact régional. Délai de soumission très court. Budget compétitif pour le secteur.',
      aiRecommendation: 'recommandé',
      aiKeywords: 'hôpital, santé, infrastructure sanitaire, Labé',
    },
    {
      reference: 'AO-2026-010',
      title: 'Fourniture de manuels scolaires pour le primaire',
      description: 'Acquisition et distribution de manuels scolaires pour 5000 écoles primaires publiques dans le cadre de la réforme curriculaire.',
      organization: 'Ministère de l\'Éducation Nationale',
      categoryId: categories[3].id,
      sourceId: source2.id,
      status: 'expiring_soon',
      region: 'Conakry',
      budget: '4500000000',
      currency: 'GNF',
      publicationDate: new Date('2026-02-10'),
      deadlineDate: new Date('2026-03-30'),
      requirements: 'Conformité avec le nouveau curriculum. Impression offset de qualité. Délai de livraison 3 mois. Distribution dans toutes les préfectures.',
      contactInfo: 'Direction des Ressources Pédagogiques, MEN, Conakry.',
      aiScore: 0.69,
      aiSummary: 'Marché de fourniture classique. Marges habituelles du secteur. Logistique de distribution complexe mais gérable.',
      aiRecommendation: 'à_considérer',
      aiKeywords: 'manuels, éducation, primaire, curriculum, distribution',
    },
    {
      reference: 'AO-2026-011',
      title: 'Installation de panneaux solaires dans les écoles rurales',
      description: 'Électrification de 300 écoles rurales par panneaux solaires avec batteries de stockage. Inclut la formation des techniciens locaux.',
      organization: 'Ministère de l\'Énergie',
      categoryId: categories[5].id,
      sourceId: source1.id,
      status: 'open',
      region: 'Kindia',
      budget: '4000000000',
      currency: 'GNF',
      publicationDate: new Date('2026-03-05'),
      deadlineDate: new Date('2026-06-05'),
      requirements: 'Certification IEC pour les panneaux. Batteries lithium. Garantie 10 ans. Formation incluse de 50 techniciens.',
      contactInfo: 'Agence Nationale de l\'Énergie, Conakry. Email: solaire@energie.gov.gn',
      aiScore: 0.91,
      aiSummary: 'Excellent projet d\'énergie renouvelable. Forte adéquation avec les tendances du marché. Facilités de financement vert disponibles.',
      aiRecommendation: 'fortement_recommandé',
      aiKeywords: 'solaire, énergie renouvelable, écoles, électrification rurale',
      isFavorite: true,
    },
    {
      reference: 'AO-2026-012',
      title: 'Réhabilitation de la route nationale Conakry-Kindia',
      description: 'Travaux de réhabilitation sur 150 km de la RN1 entre Conakry et Kindia. Inclut la construction de 5 ouvrages d\'art et la signalisation routière.',
      organization: 'Ministère des Travaux Publics',
      categoryId: categories[0].id,
      sourceId: source2.id,
      status: 'closed',
      region: 'Kindia',
      budget: '20000000000',
      currency: 'GNF',
      publicationDate: new Date('2025-09-01'),
      deadlineDate: new Date('2025-12-31'),
      requirements: 'Expérience en construction routière. Certification ISO. Matériaux conformes aux normes CEDAO.',
      contactInfo: 'Direction des Routes, MTP, Conakry.',
      aiScore: 0.80,
      aiSummary: 'Projet d\'infrastructure majeur. Financement sécurisé par bailleurs. Contraintes de délais strictes.',
      aiRecommendation: 'recommandé',
      aiKeywords: 'route, infrastructure, réhabilitation, RN1',
    },
  ]

  for (const tender of tendersData) {
    await prisma.tender.upsert({
      where: { reference: tender.reference },
      update: {},
      create: tender,
    })
  }

  // Create alerts
  const tenders = await prisma.tender.findMany()
  const alertsData = [
    {
      title: 'Nouvel appel d\'offres détecté',
      message: `Un nouvel appel d\'offres "${tenders[0]?.title || 'Construction du pont'}" a été publié par le Ministère des Travaux Publics.`,
      type: 'info',
      tenderId: tenders[0]?.id,
    },
    {
      title: 'Date limite imminente',
      message: `L\'appel d\'offres "Construction d\'un centre hospitalier régional à Labé" expire dans 3 jours.`,
      type: 'warning',
      tenderId: tenders[8]?.id,
    },
    {
      title: 'Analyse IA disponible',
      message: `L\'analyse IA de l\'appel d\'offres "Fourniture d\'équipements informatiques" est terminée avec un score de 92%.`,
      type: 'success',
      tenderId: tenders[1]?.id,
    },
    {
      title: 'Appel d\'offres clôturé',
      message: `L\'appel d\'offres "Aménagement de 500 hectares" a été clôturé. Les résultats seront publiés sous 30 jours.`,
      type: 'info',
      tenderId: tenders[5]?.id,
    },
    {
      title: 'Date limite imminente',
      message: `L\'appel d\'offres "Fourniture de manuels scolaires" expire dans 5 jours. Soumettez votre offre rapidement.`,
      type: 'warning',
      tenderId: tenders[9]?.id,
    },
    {
      title: 'Nouveau favori ajouté',
      message: `Vous avez ajouté "Installation de panneaux solaires" à vos favoris. Score IA: 91%.`,
      type: 'success',
      tenderId: tenders[10]?.id,
      isRead: true,
    },
    {
      title: 'Mise à jour du marché',
      message: `Le budget de l\'appel d\'offres "Réhabilitation de la route Conakry-Kindia" a été révisé à la hausse.`,
      type: 'info',
      tenderId: tenders[11]?.id,
      isRead: true,
    },
    {
      title: 'Alerte système',
      message: 'La source de monitoring ARMP Guinée n\'a pas été mise à jour depuis 24h. Vérifiez la connexion.',
      type: 'error',
    },
  ]

  for (const alert of alertsData) {
    await prisma.alert.create({ data: alert })
  }

  // Create some AI analyses
  await prisma.aIAnalysis.createMany({
    data: [
      {
        type: 'tender_analysis',
        input: 'Construction du pont sur le fleuve Niger à Kouroussa',
        output: JSON.stringify({
          score: 87,
          summary: 'Projet majeur d\'infrastructure avec budget conséquent. Forte compatibilité avec les entreprises spécialisées en génie civil.',
          recommendation: 'recommandé',
          keywords: ['pont', 'infrastructure', 'fleuve Niger', 'BTP'],
        }),
        model: 'glm-4',
        duration: 3200,
      },
      {
        type: 'tender_analysis',
        input: 'Fourniture d\'équipements informatiques pour les administrations',
        output: JSON.stringify({
          score: 92,
          summary: 'Marché de fourniture IT avec potentiel de renouvellement. Conditions d\'accès relativement accessibles.',
          recommendation: 'fortement_recommandé',
          keywords: ['informatique', 'digitalisation', 'équipements IT'],
        }),
        model: 'glm-4',
        duration: 2800,
      },
    ],
  })

  console.log('Seed completed successfully!')
  console.log(`Created ${categories.length} categories`)
  console.log(`Created ${tendersData.length} tenders`)
  console.log(`Created ${alertsData.length} alerts`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
