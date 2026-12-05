import { NextResponse } from 'next/server';
import type { Tender } from '@prisma/client';
import { db } from '@/lib/db';

export async function POST() {
  // Destructive demo reset is explicitly opt-in and never available in production.
  if (process.env.NODE_ENV !== 'development' || process.env.ALLOW_DEMO_SEED !== 'true') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  try {
    // Delete existing data in reverse order of dependencies
    await db.alert.deleteMany();
    await db.tender.deleteMany();
    await db.monitoringSource.deleteMany();
    await db.tenderCategory.deleteMany();

    // Create TenderCategory entries
    const categories = await Promise.all([
      db.tenderCategory.create({
        data: {
          name: 'BTP',
          description: 'Bâtiment et Travaux Publics',
          icon: 'building',
          color: '#E67E22',
        },
      }),
      db.tenderCategory.create({
        data: {
          name: 'IT',
          description: 'Technologies de l\'Information',
          icon: 'monitor',
          color: '#3498DB',
        },
      }),
      db.tenderCategory.create({
        data: {
          name: 'Santé',
          description: 'Santé et Equipements médicaux',
          icon: 'heart',
          color: '#E74C3C',
        },
      }),
      db.tenderCategory.create({
        data: {
          name: 'Éducation',
          description: 'Éducation et Formation',
          icon: 'graduation-cap',
          color: '#2ECC71',
        },
      }),
      db.tenderCategory.create({
        data: {
          name: 'Agriculture',
          description: 'Agriculture et Développement rural',
          icon: 'wheat',
          color: '#F39C12',
        },
      }),
      db.tenderCategory.create({
        data: {
          name: 'Transport',
          description: 'Transport et Infrastructure',
          icon: 'truck',
          color: '#9B59B6',
        },
      }),
    ]);

    // Create MonitoringSource entries
    const sources = await Promise.all([
      db.monitoringSource.create({
        data: {
          name: 'Direction Nationale des Marchés Publics',
          url: 'https://www.dnmp.gov.gn',
          type: 'web',
          isActive: true,
          lastSyncAt: new Date(),
        },
      }),
      db.monitoringSource.create({
        data: {
          name: 'ARMP Guinea',
          url: 'https://www.armp-guinee.org',
          type: 'web',
          isActive: true,
          lastSyncAt: new Date(),
        },
      }),
      db.monitoringSource.create({
        data: {
          name: 'Ministère des Finances',
          url: 'https://www.finances.gov.gn',
          type: 'web',
          isActive: true,
          lastSyncAt: new Date(),
        },
      }),
      db.monitoringSource.create({
        data: {
          name: 'Ministère de l\'Éducation',
          url: 'https://www.education.gov.gn',
          type: 'web',
          isActive: true,
          lastSyncAt: new Date(),
        },
      }),
      db.monitoringSource.create({
        data: {
          name: 'Journal Officiel de Guinée',
          url: 'https://www.journalofficiel.gov.gn',
          type: 'web',
          isActive: false,
        },
      }),
    ]);

    // Helper: random date in range
    const randomDate = (start: Date, end: Date): Date => {
      return new Date(start.getTime() + Math.random() * (end.getTime() - start.getTime()));
    };

    const now = new Date();
    const oneMonthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
    const threeMonthsLater = new Date(now.getFullYear(), now.getMonth() + 3, now.getDate());

    // Create sample tenders with realistic Guinean content
    const tenderData = [
      {
        reference: 'DNMP-2025-001',
        title: 'Construction d\'un centre de santé communautaire à Matam',
        description: 'Construction d\'un centre de santé communautaire de type CS2 dans la commune de Matam, Conakry. Le projet inclut la construction du bâtiment principal, la pharmacie, le logement du personnel et les aménagements extérieurs.',
        organization: 'Direction Nationale des Marchés Publics',
        categoryId: categories[2].id,
        sourceId: sources[0].id,
        status: 'open',
        region: 'Conakry',
        budget: '2 500 000 000',
        currency: 'GNF',
        requirements: 'Entreprise agréée en BTP, expérience minimale de 5 ans dans la construction sanitaire, certification ISO 9001 souhaitée.',
        contactInfo: 'M. Diallo, Direction des Marchés Publics, Tel: +224 622 00 00 00',
      },
      {
        reference: 'DNMP-2025-002',
        title: 'Fourniture d\'équipements informatiques pour les écoles primaires de Kindia',
        description: 'Acquisition et installation de 500 ordinateurs portables, 50 vidéoprojecteurs et équipements réseau pour les écoles primaires de la région de Kindia.',
        organization: 'Ministère de l\'Éducation',
        categoryId: categories[1].id,
        sourceId: sources[3].id,
        status: 'open',
        region: 'Kindia',
        budget: '1 800 000 000',
        currency: 'GNF',
        requirements: 'Fournisseur agréé, matériels neufs avec garantie de 3 ans minimum, service après-vente en Guinée.',
        contactInfo: 'Mme Touré, Ministère de l\'Éducation, Tel: +224 628 00 00 00',
      },
      {
        reference: 'ARMP-2025-003',
        title: 'Réhabilitation de la route Conakry-Kindia (tronçon de 50 km)',
        description: 'Travaux de réhabilitation de la route nationale reliant Conakry à Kindia sur un tronçon de 50 kilomètres. Inclut la pose d\'enrobé bitumineux, la construction de caniveaux et la signalisation routière.',
        organization: 'ARMP Guinea',
        categoryId: categories[5].id,
        sourceId: sources[1].id,
        status: 'open',
        region: 'Conakry',
        budget: '15 000 000 000',
        currency: 'GNF',
        requirements: 'Entreprise de BTP de catégorie A, expérience en travaux routiers de plus de 10 ans, capacité financière minimale de 5 milliards GNF.',
        contactInfo: 'M. Condé, ARMP Guinea, Tel: +224 621 00 00 00',
      },
      {
        reference: 'MINFIN-2025-004',
        title: 'Audit financier du système de gestion des recettes douanières',
        description: 'Réalisation d\'un audit complet du système informatique de gestion des recettes douanières (SYDONIA) et recommandations pour l\'amélioration de la collecte des recettes.',
        organization: 'Ministère des Finances',
        categoryId: categories[1].id,
        sourceId: sources[2].id,
        status: 'open',
        region: 'Conakry',
        budget: '500 000 000',
        currency: 'GNF',
        requirements: 'Cabinet d\'audit certifié, expérience en audit des systèmes informatiques douaniers, maîtrise du système SYDONIA.',
        contactInfo: 'M. Camara, Ministère des Finances, Tel: +224 625 00 00 00',
      },
      {
        reference: 'DNMP-2025-005',
        title: 'Fourniture de médicaments essentiels pour les centres de santé ruraux',
        description: 'Approvisionnement en médicaments essentiels génériques pour 200 centres de santé ruraux dans les régions de Boké, Nzérékoré et Kankan.',
        organization: 'Direction Nationale des Marchés Publics',
        categoryId: categories[2].id,
        sourceId: sources[0].id,
        status: 'open',
        region: 'Kankan',
        budget: '3 200 000 000',
        currency: 'GNF',
        requirements: 'Laboratoire pharmaceutique agréé, certification BPF, capacité de livraison dans les zones rurales.',
        contactInfo: 'Mme Bah, DNMP, Tel: +224 623 00 00 00',
      },
      {
        reference: 'ARMP-2025-006',
        title: 'Construction de 20 salles de classe dans la région de Nzérékoré',
        description: 'Construction de 20 salles de classe dont 5 blocs de 4 salles dans les sous-préfectures de Nzérékoré. Chaque bloc inclut les installations sanitaires et le mobilier scolaire.',
        organization: 'ARMP Guinea',
        categoryId: categories[0].id,
        sourceId: sources[1].id,
        status: 'open',
        region: 'Nzérékoré',
        budget: '4 000 000 000',
        currency: 'GNF',
        requirements: 'Entreprise de BTP, expérience en construction scolaire, délai d\'exécution de 18 mois maximum.',
        contactInfo: 'M. Kouyaté, ARMP, Tel: +224 624 00 00 00',
      },
      {
        reference: 'DNMP-2025-007',
        title: 'Projet d\'irrigation pour 500 hectares dans la plaine de Sankaran',
        description: 'Étude et réalisation d\'un système d\'irrigation gravitaire pour 500 hectares de terres agricoles dans la plaine de Sankaran, région de Faranah. Le projet inclut la construction d\'un barrage de dérivation et les canaux d\'irrigation.',
        organization: 'Direction Nationale des Marchés Publics',
        categoryId: categories[4].id,
        sourceId: sources[0].id,
        status: 'open',
        region: 'Faranah',
        budget: '8 000 000 000',
        currency: 'GNF',
        requirements: 'Bureau d\'études spécialisé en hydro-agriculture, expérience en irrigation en Afrique de l\'Ouest.',
        contactInfo: 'M. Sangaré, DNMP, Tel: +224 626 00 00 00',
      },
      {
        reference: 'MINFIN-2025-008',
        title: 'Équipements de laboratoire pour l\'Université Gamal Abdel Nasser',
        description: 'Fourniture et installation d\'équipements de laboratoire de recherche pour les facultés des sciences et de médecine de l\'Université Gamal Abdel Nasser de Conakry.',
        organization: 'Ministère des Finances',
        categoryId: categories[3].id,
        sourceId: sources[2].id,
        status: 'closed',
        region: 'Conakry',
        budget: '1 200 000 000',
        currency: 'GNF',
        requirements: 'Fournisseur spécialisé en équipements de laboratoire, installation et formation du personnel incluses.',
        contactInfo: 'Mme Diallo, Université GANC, Tel: +224 627 00 00 00',
      },
      {
        reference: 'DNMP-2025-009',
        title: 'Réhabilitation du réseau d\'eau potable de la ville de Labé',
        description: 'Travaux de réhabilitation et d\'extension du réseau de distribution d\'eau potable de la ville de Labé, incluant le remplacement de 25 km de canalisations vétustes et la construction de deux châteaux d\'eau.',
        organization: 'Direction Nationale des Marchés Publics',
        categoryId: categories[0].id,
        sourceId: sources[0].id,
        status: 'open',
        region: 'Labé',
        budget: '6 500 000 000',
        currency: 'GNF',
        requirements: 'Entreprise spécialisée en adduction d\'eau potable, expérience en Afrique de l\'Ouest, certification qualité.',
        contactInfo: 'M. Thierno Diallo, DNMP, Tel: +224 629 00 00 00',
      },
      {
        reference: 'ARMP-2025-010',
        title: 'Acquisition de bus pour le transport urbain de Conakry',
        description: 'Acquisition de 50 autobus de 80 places pour le réseau de transport urbain de l\'agglomération de Conakry. Inclut la fourniture de pièces détachées pour 2 ans et la formation des mécaniciens.',
        organization: 'ARMP Guinea',
        categoryId: categories[5].id,
        sourceId: sources[1].id,
        status: 'open',
        region: 'Conakry',
        budget: '10 000 000 000',
        currency: 'GNF',
        requirements: 'Constructeur ou distributeur agréé, normes Euro 5 minimum, service après-vente en Guinée.',
        contactInfo: 'M. Soumah, ARMP, Tel: +224 630 00 00 00',
      },
      {
        reference: 'MINFIN-2025-011',
        title: 'Service de gardiennage et sécurité des bâtiments administratifs',
        description: 'Prestation de services de gardiennage et de sécurité pour les bâtiments du ministère des Finances et de la Direction Générale des Impôts à Conakry. Effectif requis: 120 agents.',
        organization: 'Ministère des Finances',
        categoryId: categories[1].id,
        sourceId: sources[2].id,
        status: 'awarded',
        region: 'Conakry',
        budget: '900 000 000',
        currency: 'GNF',
        requirements: 'Société de gardiennage agréée, personnel formé et certifié, assurance responsabilité civile.',
        contactInfo: 'Mme Keita, Ministère des Finances, Tel: +224 631 00 00 00',
      },
      {
        reference: 'DNMP-2025-012',
        title: 'Fourniture d\'engrais et de semences améliorées pour la campagne agricole',
        description: 'Acquisition de 10 000 tonnes d\'engrais NPK et 5 000 tonnes de semences améliorées (riz, maïs, manioc) pour la campagne agricole 2025-2026 dans les 8 régions administratives.',
        organization: 'Direction Nationale des Marchés Publics',
        categoryId: categories[4].id,
        sourceId: sources[0].id,
        status: 'open',
        region: 'Kankan',
        budget: '5 000 000 000',
        currency: 'GNF',
        requirements: 'Fournisseur agréé par le Ministère de l\'Agriculture, certificats de qualité, capacité de stockage et de distribution nationale.',
        contactInfo: 'M. Bangoura, DNMP, Tel: +224 632 00 00 00',
      },
      {
        reference: 'ARMP-2025-013',
        title: 'Construction d\'un pont sur le fleuve Niger à Kouroussa',
        description: 'Études et travaux de construction d\'un pont de 300 mètres sur le fleuve Niger à Kouroussa, reliant les préfectures de Kouroussa et Kankan. Ouvrage d\'art comprenant 2 voies de circulation et une passerelle piétonne.',
        organization: 'ARMP Guinea',
        categoryId: categories[0].id,
        sourceId: sources[1].id,
        status: 'open',
        region: 'Kankan',
        budget: '25 000 000 000',
        currency: 'GNF',
        requirements: 'Entreprise de génie civil de catégorie spéciale, expérience en construction de ponts, caution de soumission de 2% du montant.',
        contactInfo: 'M. Sylla, ARMP, Tel: +224 633 00 00 00',
      },
      {
        reference: 'MINFIN-2025-014',
        title: 'Système informatique de gestion des ressources humaines de l\'État',
        description: 'Conception, développement et déploiement d\'un système intégré de gestion des ressources humaines et de la paie pour l\'ensemble des fonctionnaires de l\'État guinéen (environ 100 000 agents).',
        organization: 'Ministère des Finances',
        categoryId: categories[1].id,
        sourceId: sources[2].id,
        status: 'open',
        region: 'Conakry',
        budget: '2 000 000 000',
        currency: 'GNF',
        requirements: 'SSII ou éditeur de logiciels, expérience en SIGRHP dans un pays d\'Afrique de l\'Ouest, maintenance sur 5 ans incluse.',
        contactInfo: 'M. Traoré, Ministère des Finances, Tel: +224 634 00 00 00',
      },
      {
        reference: 'DNMP-2025-015',
        title: 'Électrification rurale de 50 villages dans la région de Boké',
        description: 'Électrification par réseau solaire hybride de 50 villages dans la préfecture de Boké. Chaque installation comprend des panneaux solaires, un groupe électrogène de secours et un réseau de distribution basse tension.',
        organization: 'Direction Nationale des Marchés Publics',
        categoryId: categories[0].id,
        sourceId: sources[0].id,
        status: 'open',
        region: 'Boké',
        budget: '7 000 000 000',
        currency: 'GNF',
        requirements: 'Entreprise spécialisée en énergie solaire, expérience en électrification rurale en Afrique, maintenance sur 10 ans.',
        contactInfo: 'Mme Diop, DNMP, Tel: +224 635 00 00 00',
      },
      {
        reference: 'DNMP-2025-016',
        title: 'Fourniture de manuels scolaires pour le primaire',
        description: 'Acquisition de 200 000 manuels scolaires couvrant les programmes de la 1ère à la 6ème année du primaire (mathématiques, français, sciences, histoire-géographie) pour les écoles publiques de Guinée.',
        organization: 'Ministère de l\'Éducation',
        categoryId: categories[3].id,
        sourceId: sources[3].id,
        status: 'closed',
        region: 'Conakry',
        budget: '1 500 000 000',
        currency: 'GNF',
        requirements: 'Maison d\'édition agréée, contenu conforme aux programmes guinéens, impression sur papier de qualité, livraison en 6 lots.',
        contactInfo: 'M. Fofana, Ministère de l\'Éducation, Tel: +224 636 00 00 00',
      },
    ];

    const tenders: Tender[] = [];
    for (const data of tenderData) {
      const publicationDate = randomDate(oneMonthAgo, now);
      const deadlineDate = randomDate(now, threeMonthsLater);

      const tender = await db.tender.create({
        data: {
          reference: data.reference,
          title: data.title,
          description: data.description,
          organization: data.organization,
          categoryId: data.categoryId,
          sourceId: data.sourceId,
          status: data.status,
          region: data.region,
          budget: data.budget,
          currency: data.currency,
          publicationDate,
          deadlineDate,
          requirements: data.requirements,
          contactInfo: data.contactInfo,
          isFavorite: Math.random() > 0.7,
          isRead: Math.random() > 0.4,
        },
      });
      tenders.push(tender);
    }

    // Create sample alerts
    const alerts = await Promise.all([
      db.alert.create({
        data: {
          title: 'Nouvel appel d\'offres publié',
          message: `Un nouvel appel d\'offres "${tenderData[0].title}" a été publié par la DNMP. Date limite: vérifiez les détails.`,
          type: 'info',
          isRead: false,
          tenderId: tenders[0].id,
        },
      }),
      db.alert.create({
        data: {
          title: 'Date limite approchante',
          message: `L\'appel d\'offres "${tenderData[3].title}" arrive à échéance dans 3 jours. Vérifiez que votre dossier est complet.`,
          type: 'warning',
          isRead: false,
          tenderId: tenders[3].id,
        },
      }),
      db.alert.create({
        data: {
          title: 'Appel d\'offres compatible détecté',
          message: `L\'IA a détecté une forte compatibilité avec votre profil pour "${tenderData[1].title}". Score: 92/100.`,
          type: 'success',
          isRead: false,
          tenderId: tenders[1].id,
        },
      }),
      db.alert.create({
        data: {
          title: 'Mise à jour de source',
          message: 'La source ARMP Guinea a été mise à jour avec 3 nouveaux appels d\'offres.',
          type: 'info',
          isRead: true,
        },
      }),
      db.alert.create({
        data: {
          title: 'Rappel de soumission',
          message: `N\'oubliez pas de soumettre votre dossier pour "${tenderData[6].title}" avant la date limite.`,
          type: 'warning',
          isRead: false,
          tenderId: tenders[6].id,
        },
      }),
    ]);

    return NextResponse.json({
      categories: categories.length,
      sources: sources.length,
      tenders: tenders.length,
      alerts: alerts.length,
    });
  } catch (error) {
    console.error('Error seeding database:', error);
    return NextResponse.json(
      { error: 'Failed to seed database' },
      { status: 500 }
    );
  }
}
