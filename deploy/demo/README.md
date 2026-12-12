# Démonstration client

Le proxy commun joint `tender360-web:3000` sur le réseau Docker externe `edge`. Aucun port n'est publié. PostgreSQL et les deux workers n'ont pas de route vers l'extérieur ; le moteur PDF n'a aucun réseau.

Secrets, comptes et sauvegardes sont dans `DEMO_HOME` (par défaut `~/tender360-demo`), hors du dépôt.

## Installation

À lancer sur le serveur, avec le compte qui gère Docker. Il faut `git`, `gh`, `bun` 1.3.4 et Docker Compose v2. Rien n'est construit sur le serveur.

1. **Vérifier la place et le réseau.** Seuils : voir « Mémoire et disque ».

   ```bash
   df -h / ; free -m
   docker network inspect edge --format '{{.Name}}'
   docker ps -a --filter label=com.docker.compose.project=tender360-demo   # doit être vide
   ```

2. **Choisir l'adresse.** Son nom doit déjà mener au serveur : `getent ahosts demo.example.org`. Remplacez `demo.example.org` partout ci-dessous.

3. **Produire les images dans GitHub Actions**, sur le commit à installer (une vingtaine de minutes). Elles sont gardées 7 jours.

   ```bash
   gh workflow run demo.yml --repo skaba89/guinea-tender-ai --ref main
   gh run list --repo skaba89/guinea-tender-ai --workflow demo.yml --event workflow_dispatch --limit 1 --json databaseId,headSha,conclusion
   run=<databaseId> sha=<headSha>      # seulement si conclusion = success
   ```

4. **Récupérer le code et les images du même commit.**

   ```bash
   git clone https://github.com/skaba89/guinea-tender-ai.git ~/tender360-app && cd ~/tender360-app
   git checkout "$sha"
   gh run download "$run" --name "tender360-demo-images-$sha" --dir ~/tender360-images
   deploy/demo/demo.sh configure https://demo.example.org      # une seule fois : génère les secrets
   deploy/demo/demo.sh import ~/tender360-images/tender360-demo-images-"$sha".tar.gz
   rm -r ~/tender360-images
   ```

5. **Démarrer.** Rien n'est encore visible de l'extérieur.

   ```bash
   deploy/demo/demo.sh deploy       # migrations en propriétaire, rôles, puis les services
   deploy/demo/demo.sh accounts     # entreprise fictive ; comptes dans ~/tender360-demo/accounts
   deploy/demo/demo.sh collect      # vrais avis publics de la Banque mondiale
   deploy/demo/demo.sh status       # les cinq services « healthy » ou « Up »
   ```

6. **Ouvrir l'accès.** Dans le dossier du proxy commun, créer `sites/tender360.caddy` :

```caddy
demo.example.org {
	encode zstd gzip
	# Un document du coffre fait 10 Mo au plus.
	request_body {
		max_size 12MB
	}
	header -Server
	reverse_proxy tender360-web:3000
}
```

   L'application envoie elle-même ses en-têtes de sécurité. Le script de rechargement du proxy valide la configuration avant de l'appliquer. S'il refuse, retirez le fichier : les autres sites ne changent pas.

7. **Contrôler de l'extérieur**, puis regarder que les autres sites répondent toujours.

   ```bash
   bun deploy/demo/check.ts https://demo.example.org ~/tender360-demo/accounts/owner.txt
   ```

8. **Mettre les secrets à l'abri.** Copiez `~/tender360-demo/demo.env` ailleurs que sur le serveur : sans ses clés, les documents du coffre et les codes MFA sont perdus, même avec une sauvegarde. Ajoutez les trois comptes dans une application d'authentification (lien `otpauth://` de chaque fichier).

`collect` est le seul conteneur relié à internet, le temps d'une collecte. Le worker permanent ne collecte pas.

### Tout retirer

Dans cet ordre : `sites/tender360.caddy` et rechargement du proxy, puis les conteneurs. Les données restent dans les volumes.

```bash
cd ~/tender360-app
TENDER360_RELEASE=$(cat ~/tender360-demo/release) DEMO_HOME=~/tender360-demo docker compose --env-file ~/tender360-demo/demo.env -f deploy/demo/compose.yml down
```

Avec `down --volumes`, la base, le coffre et les documents sont **effacés définitivement**. Les images se retirent une à une, par leur nom : `docker image rm tender360-demo-web:<sha>`. Jamais de `docker prune` sur un serveur partagé.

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

`reset` sauvegarde, puis efface l'entreprise fictive, ses fichiers, ses documents produits et les comptes créés par une invitation, et la recrée. Les trois comptes de démonstration, leurs codes MFA et les avis collectés restent. La commande refuse une base qui contient autre chose que la démonstration.

Les documents produits ne sont pas dans la sauvegarde : après une restauration, relancez leur production.

Les sauvegardes et les anciennes images ne sont jamais supprimées automatiquement.

## Mémoire et disque

Mesures faites dans GitHub Actions le 12/12/2026, avec les limites de `compose.yml` et sans échange (`memswap_limit` = `mem_limit`).

| Conteneur | Limite | Au repos | Pic, 50 utilisateurs simulés |
|---|---|---|---|
| `tender360-web` | 512 Mio | 66 Mio | 186 Mio |
| `tender360-demo-db` | 256 Mio | 29 Mio | 113 Mio |
| `tender360-demo-worker` | 192 Mio | 32 Mio | 57 Mio |
| **Total** | **960 Mio** | **127 Mio** | **356 Mio** |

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

### Lecture des PDF et modèle d'IA

| Configuration | Pic total |
|---|---|
| Saisie manuelle des exigences (installée) | 356 Mio |
| Avec un lecteur de PDF, sans modèle (recommandée, service à ajouter) | 706 Mio |
| Avec la Gateway et Ollama en permanence (déconseillée) | 2,0 Gio |

Le lecteur est une instance de la DSIG AI Gateway propre à Tender360. `/v1/documents/extract` y fonctionne sans Ollama, sans base et sans Valkey. Essai du 12/12 avec des PDF fictifs, un processeur, 512 Mio sans échange et aucun réseau : 84 Mio au repos, 350 Mio au plus.

| PDF | Durée |
|---|---|
| 50 pages de texte | 3,3 s |
| 5 pages scannées, 200 points par pouce | 22 s |
| 10 pages scannées, 300 points par pouce | 40 s |

`OMP_THREAD_LIMIT=1` est indispensable : sans ce réglage, les 5 pages scannées ont échoué après 146 s. La Gateway abandonne après 180 s : envoyez un DAO scanné par parties de 20 pages au plus.

Avec `ENABLE_DAO_AI=false`, les exigences sont repérées par mots-clés puis validées à la main. Pour montrer le modèle (`qwen3:0.6b` : Ollama 1 419 Mio et Gateway 310 Mio au plus), lancez l'analyse avant la présentation, puis arrêtez Ollama : les résultats sont enregistrés en base.

## Tentatives de connexion

`TRUST_PROXY_CLIENT_IP=true` : l'application lit l'adresse du visiteur dans la dernière valeur de `X-Forwarded-For`, celle qu'écrit le proxy. Budgets par 10 minutes, connexions réussies comprises : 30 par réseau, 5 par compte et par réseau, 50 par compte au total. Un visiteur qui épuise ses essais ne bloque que lui-même.

- Le proxy doit voir la vraie adresse du visiteur et ne pas reprendre un `X-Forwarded-For` reçu (comportement par défaut de Caddy sans `trusted_proxies`).
- Des personnes derrière la même connexion internet partagent le budget de 30.
- Une attaque menée depuis au moins dix adresses sur une adresse e-mail connue peut encore bloquer ce compte jusqu'à la fin de la période de 10 minutes.
- Les autres conteneurs du réseau `edge` peuvent joindre l'application sans passer par le proxy, donc annoncer l'adresse de leur choix.
