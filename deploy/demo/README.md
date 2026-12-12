# Démonstration client

Le proxy commun joint `tender360-web:3000` sur le réseau Docker externe `edge`. Aucun port n'est publié. PostgreSQL et le worker n'ont pas de route vers l'extérieur.

Secrets, comptes et sauvegardes sont dans `DEMO_HOME` (par défaut `~/tender360-demo`), hors du dépôt.

## Installation

```bash
deploy/demo/demo.sh configure https://adresse-publique   # une seule fois : génère les secrets
deploy/demo/demo.sh build                                # images étiquetées par le SHA courant
deploy/demo/demo.sh deploy                               # migrations en propriétaire, rôles, web, worker
deploy/demo/demo.sh accounts                             # entreprise fictive ; comptes dans DEMO_HOME/accounts
deploy/demo/demo.sh collect                              # vrais avis publics de la Banque mondiale
bun deploy/demo/check.ts https://adresse-publique ~/tender360-demo/accounts/owner.txt
```

Gardez une copie de `demo.env` ailleurs que sur le serveur : sans ses clés, les documents du coffre et les codes MFA sont perdus, même avec une sauvegarde.

`collect` est le seul conteneur relié à internet, le temps d'une collecte. Le worker permanent ne collecte pas.

## Exploitation

| Besoin | Commande |
|---|---|
| Mise à jour | `git checkout <sha>`, puis `demo.sh build` et `demo.sh deploy` (sauvegarde automatique avant migration) |
| Retour au SHA précédent | `demo.sh rollback` |
| Sauvegarde (base et coffre) | `demo.sh backup` |
| Restauration | `demo.sh restore <dossier de sauvegarde>` |
| Remise à zéro avant une présentation | `demo.sh reset` |
| État, journaux | `demo.sh status`, `demo.sh logs tender360-web` |

`rollback` ne défait pas les migrations. Si l'ancienne version ne fonctionne pas avec la nouvelle base, utilisez `restore` avec la sauvegarde faite par `deploy` : le travail saisi depuis est perdu.

`reset` sauvegarde, puis efface l'entreprise fictive, ses fichiers et les comptes créés par une invitation, et la recrée. Les trois comptes de démonstration, leurs codes MFA et les avis collectés restent. La commande refuse une base qui contient autre chose que la démonstration.

Les sauvegardes et les anciennes images ne sont jamais supprimées automatiquement.

## Tentatives de connexion

`TRUST_PROXY_CLIENT_IP=true` : l'application lit l'adresse du visiteur dans la dernière valeur de `X-Forwarded-For`, celle qu'écrit le proxy. Budgets par 10 minutes, connexions réussies comprises : 30 par réseau, 5 par compte et par réseau, 50 par compte au total. Un visiteur qui épuise ses essais ne bloque que lui-même.

- Le proxy doit voir la vraie adresse du visiteur et ne pas reprendre un `X-Forwarded-For` reçu (comportement par défaut de Caddy sans `trusted_proxies`).
- Des personnes derrière la même connexion internet partagent le budget de 30.
- Une attaque menée depuis au moins dix adresses sur une adresse e-mail connue peut encore bloquer ce compte jusqu'à la fin de la période de 10 minutes.
- Les autres conteneurs du réseau `edge` peuvent joindre l'application sans passer par le proxy, donc annoncer l'adresse de leur choix.
