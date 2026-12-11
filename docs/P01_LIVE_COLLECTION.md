# P01-E — Collecte réelle Banque mondiale (Guinée)

Date de l'exécution : 11 décembre 2026, 23:43 (heure de Paris).

## Ce qui a été exécuté

Une lecture HTTP de l'API publique de la Banque mondiale, URL fixe (aucun URL fourni par l'utilisateur) :

`https://search.worldbank.org/api/v2/procnotices?format=json&rows=100&qterm=%22Guinea%22&fl=id,notice_type,noticedate,notice_status,project_ctry_name,project_name,bid_reference_no,bid_description,submission_date`

Commande : `bun scripts/collect-world-bank-guinea.ts`

Résultat observé à `2026-12-11T22:43:18.352Z` :

- Réponse JSON acceptée (`content-type: text/plain`, corps JSON).
- `synthetic: false` (provenance `verified_source` uniquement après cette lecture).
- 75 avis conservés, 25 ignorés (`unknown_country`, libellés régionaux non codés en ISO).
- Pays conservés : GN 63, GW 9, PG 2, SL 1. Papouasie-Nouvelle-Guinée n'est pas codée GN. Guinée-Bissau est codée GW.
- Statuts : 75 `closed`. Aucun avis ouvert dans ce lot.
- Exemples publics GN : `OP00486856`, `OP00486851`, `OP00486542`, `OP00486573`.

Une seconde lecture, quelques minutes plus tard, a été persistée dans une base SQLite temporaire (`prisma db push` puis `collectAndPersistWorldBankGuinea`) puis détruite :

- 75 lignes `verified_source`, 0 ligne `demo`, 63 avis GN, tous `closed`.

Le radar existant (`getRankedOpportunities`) ne promeut que `verified_source`. Un avis `closed` reste en priorité `REVIEW`. Ces avis ne sont pas présentés comme des appels d'offres ouverts.

## Blocages

- DGCMP (`https://dgcmp.gov.gn/appels-doffres/`) : HTTP 403 le 11 décembre 2026 à 23:39 (heure de Paris). Aucune page collectée, aucun avis inventé.
- Banque africaine de développement : aucune API autorisée n'a été appelée dans cette campagne.
- Le lot Banque mondiale du 11 décembre 2026 ne contient pas d'avis guinéen encore ouvert (les manifestations d'intérêt et invitations vues ont une date de soumission déjà passée, donc statut `closed`).

Les jeux de tests unitaires utilisent des identifiants `FIX` / `OP-*-1` et la provenance `demo`. Ils sont refusés par `persistVerifiedNotices`.
