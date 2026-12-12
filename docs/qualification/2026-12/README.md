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

## Limites

- Les durées de sauvegarde et de restauration portent sur une très petite base : elles ne disent rien d'un volume réel.
- Le générateur de charge, l'application et la base partagent la même machine.
- Lectures seulement : aucune charge en écriture ni en génération de documents n'a été mesurée.
- gitleaks ne voit que les formes de secrets qu'il connaît.
