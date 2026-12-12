# Qualification technique, décembre 2026

Tout a été exécuté dans GitHub Actions (machine partagée à 4 cœurs, 16 Go) sur un environnement jetable et des données fictives. Rien n'a été mesuré sur le serveur de démonstration.

| Contrôle | Résultat | Commit, date |
|---|---|---|
| Navigateur (`e2e/`) : MFA, refus sans session, isolation, rôles, parcours, pages en 1440, 820, 390 et 360 px, axe-core, CSP active | 33 réussis, 0 échec | `eb05c490`, 12/12 |
| Arrêt de PostgreSQL pendant l'usage (`deploy/rec/outage-check.sh`) | `/api/ready` 503, pages servies ; reprise sans redémarrage, 884 ms après le retour de la base | `eb05c490`, 12/12 |
| Sauvegarde puis restauration isolée (`deploy/rec/restore-check.sh`) | 42 tables et 88 lignes identiques, mêmes politiques RLS et droits ; sauvegarde 154 ms, restauration 199 ms | `eb05c490`, 12/12 |
| Démonstration derrière Caddy (`demo.yml`) | 13 contrôles sur 13 ; installation, remise à zéro, restauration, mise à jour et retour arrière réussis | `eb05c490`, 12/12 |
| 150 connexions erronées d'un même visiteur, avec un `X-Forwarded-For` inventé à chaque fois | 5 refusées (401), 145 bloquées (429) ; connexion réussie au même moment depuis un autre réseau | `eb05c490`, 12/12 |
| Secrets dans l'historique complet (gitleaks 8.28, 495 commits) | 1 signalement, faux positif (nom d'une clé `localStorage`) | 12/12 |
| Vulnérabilités de l'image web (Trivy 0.67.2) | 0 critique ; 46 élevées, toutes sans correctif publié par Debian | `d38961e5`, 12/12 |

## Charge

50 utilisateurs connectés, lectures seules, 61 s, 2000 avis fictifs. Les deux mesures ont eu lieu avant et après la mise en mémoire de la liste d'avis (`latestNotices`), sur le même type de machine (`load-before.json`, `load-after.json`).

| | Avant (`d8a21fe8`) | Après (`d38961e5`) |
|---|---|---|
| Requêtes par seconde | 43 | 123 |
| Erreurs | 0 | 0 |
| Toutes les requêtes, p50 / p95 / p99 | 1100 / 2425 / 2785 ms | 354 / 808 / 890 ms |
| Avis classés, p50 / p95 | 1779 / 2420 ms | 627 / 784 ms |
| Échéances, p50 / p95 | 2179 / 2901 ms | 766 / 899 ms |
| Cockpit, p50 / p95 | 804 / 1255 ms | 321 / 475 ms |

Les utilisateurs simulés enchaînent les requêtes sans pause : la charge est plus forte que celle de 50 personnes.

## Limites

- Les durées de sauvegarde et de restauration portent sur une très petite base : elles ne disent rien d'un volume réel.
- Le générateur de charge, l'application et la base partagent la même machine.
- Lectures seulement : aucune charge en écriture ni en génération de documents n'a été mesurée.
- gitleaks ne voit que les formes de secrets qu'il connaît.
