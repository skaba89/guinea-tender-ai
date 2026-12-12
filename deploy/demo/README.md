# Démonstration client

Le proxy commun joint `tender360-web:3000` sur le réseau Docker externe `edge`. Aucun port n'est publié. PostgreSQL et le worker n'ont pas de route vers l'extérieur.

Secrets, comptes et sauvegardes sont dans `DEMO_HOME` (par défaut `~/tender360-demo`), hors du dépôt.

## Installation

```bash
deploy/demo/demo.sh configure https://adresse-publique   # une seule fois : génère les secrets
deploy/demo/demo.sh import images.tar.gz                 # images du SHA courant, construites par GitHub Actions
deploy/demo/demo.sh deploy                               # migrations en propriétaire, rôles, web, worker
deploy/demo/demo.sh accounts                             # entreprise fictive ; comptes dans DEMO_HOME/accounts
deploy/demo/demo.sh collect                              # vrais avis publics de la Banque mondiale
bun deploy/demo/check.ts https://adresse-publique ~/tender360-demo/accounts/owner.txt
```

Les images viennent du workflow « Demonstration deployment », lancé à la main sur le commit voulu : `gh workflow run demo.yml --ref main`, puis `gh run download <id>`. Le serveur évite ainsi un `next build`. `demo.sh build` reste possible sur une machine qui a de la marge.

Gardez une copie de `demo.env` ailleurs que sur le serveur : sans ses clés, les documents du coffre et les codes MFA sont perdus, même avec une sauvegarde.

`collect` est le seul conteneur relié à internet, le temps d'une collecte. Le worker permanent ne collecte pas.

## Exploitation

| Besoin | Commande |
|---|---|
| Mise à jour | `git checkout <sha>`, puis `demo.sh import` et `demo.sh deploy` (sauvegarde automatique avant migration) |
| Retour au SHA précédent | `demo.sh rollback` |
| Sauvegarde (base et coffre) | `demo.sh backup` |
| Restauration | `demo.sh restore <dossier de sauvegarde>` |
| Remise à zéro avant une présentation | `demo.sh reset` |
| État, mémoire, taille des images, disque libre ; journaux | `demo.sh status`, `demo.sh logs tender360-web` |

`rollback` ne défait pas les migrations. Si l'ancienne version ne fonctionne pas avec la nouvelle base, utilisez `restore` avec la sauvegarde faite par `deploy` : le travail saisi depuis est perdu.

`reset` sauvegarde, puis efface l'entreprise fictive, ses fichiers et les comptes créés par une invitation, et la recrée. Les trois comptes de démonstration, leurs codes MFA et les avis collectés restent. La commande refuse une base qui contient autre chose que la démonstration.

Les sauvegardes et les anciennes images ne sont jamais supprimées automatiquement.

## Mémoire et disque

Mesures faites dans GitHub Actions le 12/12/2026, avec les limites de `compose.yml` et sans échange (`memswap_limit` = `mem_limit`).

| Conteneur | Limite | Au repos | Pic, 50 utilisateurs simulés |
|---|---|---|---|
| `tender360-web` | 512 Mio | 66 Mio | 171 Mio |
| `tender360-demo-db` | 256 Mio | 29 Mio | 114 Mio |
| `tender360-demo-worker` | 192 Mio | 32 Mio | 57 Mio |
| **Total** | **960 Mio** | **127 Mio** | **342 Mio** |

Une tâche ponctuelle (`migrate`, `accounts`, `collect`) ajoute 384 Mio au plus, le temps de son exécution.

| Disque | Taille |
|---|---|
| Image web | 845 Mo |
| Image des tâches et du worker | 1,94 Go |
| Les deux ensemble, couches communes comptées une fois | 2,42 Go |
| Archive à importer, à supprimer ensuite | 0,5 Go |
| Base après collecte de 409 avis réels | 51 Mo |
| Une sauvegarde (base et coffre presque vide) | 0,24 Mo, 0,5 s |

`postgres:16` s'ajoute (667 Mo) s'il n'est pas déjà sur le serveur. Prévoyez 3 Go libres pour l'installation, et jusqu'à autant pour garder la version précédente, nécessaire à `rollback` (moins si les dépendances n'ont pas changé).

### Modèle d'IA local

Il n'est pas installé avec la démonstration. Mesuré le 12/12 sur un serveur partagé dont l'échange était plein, avec `qwen3:0.6b` (contexte de 2048 jetons) : Ollama 1 419 Mio au plus, dont environ 800 Mio non récupérables, et Gateway 310 Mio au plus.

| Configuration | Pic total |
|---|---|
| Sans modèle (retenue) | 0,33 Gio |
| Avec Ollama et la Gateway en permanence | 2,0 Gio |

Si la marge du serveur est inférieure à 4 Gio, n'exécutez pas le modèle en permanence. Avec l'analyse des DAO de #257, les résultats sont enregistrés en base : lancez-la avant la présentation, puis arrêtez Ollama. Les exigences, leurs pages et leur validation restent disponibles.

## Tentatives de connexion

`TRUST_PROXY_CLIENT_IP=true` : l'application lit l'adresse du visiteur dans la dernière valeur de `X-Forwarded-For`, celle qu'écrit le proxy. Budgets par 10 minutes, connexions réussies comprises : 30 par réseau, 5 par compte et par réseau, 50 par compte au total. Un visiteur qui épuise ses essais ne bloque que lui-même.

- Le proxy doit voir la vraie adresse du visiteur et ne pas reprendre un `X-Forwarded-For` reçu (comportement par défaut de Caddy sans `trusted_proxies`).
- Des personnes derrière la même connexion internet partagent le budget de 30.
- Une attaque menée depuis au moins dix adresses sur une adresse e-mail connue peut encore bloquer ce compte jusqu'à la fin de la période de 10 minutes.
- Les autres conteneurs du réseau `edge` peuvent joindre l'application sans passer par le proxy, donc annoncer l'adresse de leur choix.
