# P01 — Collectes réelles, Banque mondiale

Exécutée le 12 décembre 2026 avec `bun scripts/collect-publishers.ts`, rôle PostgreSQL `tender360_worker`, base de test jetable.

| Passage | Heure (UTC) | Reçus | Créés | Inchangés | Ignorés |
|---|---|---|---|---|---|
| 1 | 07:41:14 | 406 | 403 | 0 | 3 (sans intitulé) |
| 2 | 07:41:29 | 406 | 0 | 403 | 3 |

- Empreinte SHA-256 de la réponse, identique aux deux passages : `a6e3909bc090442fcbdfa22bfb40096a6432fdaf22a2602d6bb80e876867a8d3`.
- Statuts obtenus : 397 clos (dont 293 attributions), 3 ouverts, 3 à vérifier.
- Avis ouverts ce jour-là : `OP00480957`, `OP00482716`, `OP00485596`.
- Une collecte de la veille par l'ancienne API de recherche n'avait trouvé aucun avis ouvert : elle ne lisait que les 100 premiers résultats de la recherche « Guinea ».

## Sous-région, 14 pays, même jour à 08:07 UTC

Durée 4 min 17 s, 2 secondes entre deux pages d'un même pays, aucun échec. 9 764 lignes reçues, 9 338 avis créés, 403 inchangés, 23 lignes écartées (sans intitulé, doublon ou autre pays).

| Pays | Avis | Ouverts |
|---|---|---|
| Guinée | 403 | 3 |
| Côte d'Ivoire | 2 002 | 16 |
| Niger | 1 287 | 14 |
| Ghana | 409 | 9 |
| Mali | 794 | 6 |
| Libéria | 578 | 3 |
| Togo | 169 | 3 |
| Gambie | 337 | 3 |
| Burkina Faso | 1 551 | 3 |
| Bénin | 380 | 2 |
| Mauritanie | 532 | 2 |
| Sénégal | 663 | 2 |
| Guinée-Bissau | 159 | 2 |
| Sierra Leone | 477 | 0 |
| **Total** | **9 741** | **68** |

Le jeu de données ne contient aucune ligne pour le Cap-Vert sur la période : ce pays n'est pas suivi.

Non observés dans les données réelles à cette date, donc couverts seulement par des tests sur des données fabriquées : annulation, modification, retrait, plusieurs pages.
