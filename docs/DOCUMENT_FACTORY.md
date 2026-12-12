# Production des documents

`/workspace/proposals` produit le mémoire technique (Word, PDF), la lettre de soumission (Word, PDF), la matrice de conformité (Excel, PDF), l'offre financière (PDF) et le dossier complet (ZIP, avec BPU et DQE Excel, pièces du coffre, manifeste et sommes SHA-256).

## Trois processus, sans accès croisé

| Processus | Rôle | Accès |
|---|---|---|
| Application web | vérifie les droits, fige le contenu, inscrit la demande dans `DocumentJob` | base (rôle web), fichiers produits en lecture |
| Worker (`scripts/document-worker.ts`, image des tâches de l'application) | prend les demandes une à une, assemble, chiffre le résultat | base (`WORKER_DATABASE_URL`), coffre en lecture, fichiers produits, dossier d'échange |
| Moteur PDF (`deploy/document-worker/Dockerfile`) | transforme un HTML en PDF | dossier d'échange seulement : ni réseau, ni base, ni clé |

Le worker ne reçoit pas le socket Docker : il dépose `in/<id>.html` dans le dossier d'échange et attend `out/<id>.pdf` ou `out/<id>.err`. Chaque fichier est publié par renommage, donc jamais lu à moitié. Le moteur actualise `out/alive` ; s'il se tait, la demande échoue avec un message clair. Chaque rendu s'exécute dans un sous-processus limité en mémoire et en temps. Les textes sont effacés du dossier d'échange après chaque rendu : placez-le sur un volume `tmpfs`.

## Attente

Le worker date le fichier `.worker-alive` de `DOCUMENT_FACTORY_ROOT` toutes les 15 secondes, tant qu'il lit la file. Après une minute d'attente, la page dit si le service est occupé (signe de vie récent) ou s'il ne répond pas (aucun signe depuis une minute). Une demande dont le worker a disparu est signalée à la fin de son bail. Elle reste dans la file dans tous les cas.

## Règles

- Le contenu est figé au moment de la demande (`inputJson`, avec son empreinte). Le worker n'a pas accès aux offres financières : il ne reçoit que la vue destinée à l'acheteur, sans coût ni marge.
- Un document est un **brouillon** tant que la candidature n'est pas approuvée, ou que la pièce elle-même n'est pas validée. Le manifeste indique la version approuvée (`bid.approvedVersion`), ou `null`.
- L'approbation ne contrôle ni les sections ni l'offre. La page, le manifeste (`memoir`, `financialOffer`) et la fiche de contrôle nomment les sections absentes ou non validées, les affirmations sans source et une offre encore en brouillon. Le dossier complet ne contient que les sections validées (`listValidatedSections`) et nomme les autres ; le mémoire demandé seul est un document de travail, où elles figurent marquées « brouillon ». Une section non validée laisse le mémoire et le dossier en « brouillon », même après approbation. Tout ce qui est interne (fiche de contrôle, `manifest.json`) est dans `99_Interne_a_retirer/`, à supprimer avant la remise. Le `SHA256SUMS` de la racine ne couvre que les documents à remettre : il reste vérifiable après cette suppression. Le dossier interne a le sien.
- La matrice reprend les décisions de la page de conformité. Une exigence que personne n'a relue figure à la fin, marquée « Non relue », et n'entre dans aucun total de conformité.
- Bail de 3 minutes, renouvelé pendant le travail. Après trois interruptions, la demande échoue. Une annulation prend effet à l'étape suivante.
- Les fichiers produits sont chiffrés avec le trousseau du coffre et effacés, avec leur contenu figé, après 30 jours. Gardez donc une ancienne clé dans `VAULT_KEYS` au moins 30 jours après une rotation.
- Tender360 n'envoie rien à l'acheteur.

## Configuration

Application web et worker : `VAULT_STORAGE_ROOT`, `VAULT_KEYS`, `VAULT_CURRENT_KEY` (voir `docs/VAULT.md`) et `DOCUMENT_FACTORY_ROOT`, dossier privé distinct du coffre. Worker seul : `WORKER_DATABASE_URL`, `RENDER_EXCHANGE_ROOT`. Sans configuration, les routes répondent 503.

```
docker build -f deploy/document-worker/Dockerfile -t tender360-render .

docker run -d --name render --user 1000:1000 --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 700m --memory-swap 700m --cpus 1 --pids-limit 64 --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  -v <échange>:/data/exchange tender360-render /app/render-service.py /data/exchange

# image « jobs » de deploy/app/Dockerfile
docker run -d --name document-worker --user 1000:1000 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
  --memory 384m --memory-swap 384m \
  -e WORKER_DATABASE_URL -e VAULT_STORAGE_ROOT=/data/vault -e VAULT_KEYS -e VAULT_CURRENT_KEY \
  -e DOCUMENT_FACTORY_ROOT=/data/documents -e RENDER_EXCHANGE_ROOT=/data/exchange \
  -v <coffre>:/data/vault:ro -v <documents>:/data/documents -v <échange>:/data/exchange tender360-jobs bun scripts/document-worker.ts
```

Application web, worker et moteur PDF s'exécutent sous le même utilisateur (1000) : les fichiers privés sont en mode 0600, les dossiers en 0700. Les volumes doivent lui appartenir.

## Mémoire du moteur PDF

700 Mio, sans swap. Chaque document a son propre plafond, 128 Mio sous celui du conteneur : il est arrêté avant que le noyau n'intervienne. L'utilisateur lit alors « document trop volumineux, aucun fichier n'a été produit » et peut relancer. Le journal du moteur indique le pic de chaque document.

| Document | Pic mesuré |
|---|---|
| Documents de démonstration | 69 à 72 Mio |
| Matrice de 200 exigences | 107 Mio |
| Offre de 300 lignes | 180 Mio |
| Matrice de 1 000 exigences | 264 Mio |
| Mémoire de 8 sections de 20 000 caractères | 269 Mio |
| 100 000 tableaux (abus) | arrêté à 517 Mio |

## Contrôles

- `bun test src/lib/document-factory`
- `bun scripts/test-pdf-dossier.ts <cible.zip> [draft]` puis `python scripts/verify-pdf-dossier.py <cible.zip> [draft]`
- `python scripts/verify-proposal-pdf.py` : rendu, arrêt d'un document trop volumineux, document suivant produit
- `bun scripts/test-document-queue-postgres.ts`, sur une base jetable, avec les deux rôles restreints
- Dossier extrait : `sha256sum -c SHA256SUMS`, et de même dans `99_Interne_a_retirer/`
