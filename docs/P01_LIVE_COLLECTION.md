# P01 — Collecte réelle, Banque mondiale, Guinée

Exécutée le 12 décembre 2026 avec `bun scripts/collect-publishers.ts`, rôle PostgreSQL `tender360_worker`, base de test jetable.

| Passage | Heure (UTC) | Reçus | Créés | Inchangés | Ignorés |
|---|---|---|---|---|---|
| 1 | 07:41:14 | 406 | 403 | 0 | 3 (sans intitulé) |
| 2 | 07:41:29 | 406 | 0 | 403 | 3 |

- Empreinte SHA-256 de la réponse, identique aux deux passages : `a6e3909bc090442fcbdfa22bfb40096a6432fdaf22a2602d6bb80e876867a8d3`.
- Statuts obtenus : 397 clos (dont 293 attributions), 3 ouverts, 3 à vérifier.
- Avis ouverts ce jour-là : `OP00480957`, `OP00482716`, `OP00485596`.
- Une collecte de la veille par l'ancienne API de recherche n'avait trouvé aucun avis ouvert : elle ne lisait que les 100 premiers résultats de la recherche « Guinea ».

Non observés dans les données réelles à cette date, donc couverts seulement par des tests sur des données fabriquées : annulation, modification, retrait, plusieurs pages.
