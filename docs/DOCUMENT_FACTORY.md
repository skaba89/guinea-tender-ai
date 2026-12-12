# Production des documents

`/workspace/proposals` produit le mémoire technique (Word, PDF), la lettre de soumission (Word, PDF), la matrice de conformité (Excel, PDF), l'offre financière (PDF) et le dossier complet (ZIP, avec BPU et DQE Excel, pièces du coffre, manifeste et sommes SHA-256).

## Trois processus, sans accès croisé

| Processus | Rôle | Accès |
|---|---|---|
| Application web | vérifie les droits, fige le contenu, inscrit la demande dans `DocumentJob` | base (rôle web), fichiers produits en lecture |
| Worker (`deploy/document-worker/Dockerfile.queue`) | prend les demandes une à une, assemble, chiffre le résultat | base (`WORKER_DATABASE_URL`), coffre en lecture, fichiers produits, dossier d'échange |
| Moteur PDF (`deploy/document-worker/Dockerfile`) | transforme un HTML en PDF | dossier d'échange seulement : ni réseau, ni base, ni clé |

Le worker ne reçoit pas le socket Docker : il dépose `in/<id>.html` dans le dossier d'échange et attend `out/<id>.pdf` ou `out/<id>.err`. Chaque fichier est publié par renommage, donc jamais lu à moitié. Le moteur actualise `out/alive` ; s'il se tait, la demande échoue avec un message clair. Chaque rendu s'exécute dans un sous-processus limité en mémoire et en temps. Les textes sont effacés du dossier d'échange après chaque rendu : placez-le sur un volume `tmpfs`.

## Règles

- Le contenu est figé au moment de la demande (`inputJson`, avec son empreinte). Le worker n'a pas accès aux offres financières : il ne reçoit que la vue destinée à l'acheteur, sans coût ni marge.
- Un document est un **brouillon** tant que la candidature n'est pas approuvée, ou que la pièce elle-même n'est pas validée. Le manifeste indique la version approuvée (`bid.approvedVersion`), ou `null`.
- Bail de 3 minutes, renouvelé pendant le travail. Après trois interruptions, la demande échoue. Une annulation prend effet à l'étape suivante.
- Les fichiers produits sont chiffrés avec le trousseau du coffre et effacés, avec leur contenu figé, après 30 jours. Gardez donc une ancienne clé dans `VAULT_KEYS` au moins 30 jours après une rotation.
- Tender360 n'envoie rien à l'acheteur.

## Configuration

Application web et worker : `VAULT_STORAGE_ROOT`, `VAULT_KEYS`, `VAULT_CURRENT_KEY` (voir `docs/VAULT.md`) et `DOCUMENT_FACTORY_ROOT`, dossier privé distinct du coffre. Worker seul : `WORKER_DATABASE_URL`, `RENDER_EXCHANGE_ROOT`. Sans configuration, les routes répondent 503.

```
docker build -f deploy/document-worker/Dockerfile -t tender360-render .
docker build -f deploy/document-worker/Dockerfile.queue -t tender360-document-worker .

docker run -d --name render --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 1g --cpus 1 --pids-limit 64 --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  -v <échange>:/exchange tender360-render /app/render-service.py /exchange

docker run -d --name document-worker --read-only --cap-drop ALL --security-opt no-new-privileges --memory 512m --cpus 1 \
  -e WORKER_DATABASE_URL -e VAULT_STORAGE_ROOT=/vault -e VAULT_KEYS -e VAULT_CURRENT_KEY \
  -e DOCUMENT_FACTORY_ROOT=/documents -e RENDER_EXCHANGE_ROOT=/exchange \
  -v <coffre>:/vault:ro -v <documents>:/documents -v <échange>:/exchange tender360-document-worker
```

Le worker et le moteur PDF s'exécutent sous l'utilisateur 10001, propriétaire du dossier d'échange. L'application web doit pouvoir lire `DOCUMENT_FACTORY_ROOT`, et le worker lire `VAULT_STORAGE_ROOT` : donnez-leur le même propriétaire.

## Contrôles

- `bun test src/lib/document-factory`
- `bun scripts/test-pdf-dossier.ts <cible.zip> [draft]` puis `python scripts/verify-pdf-dossier.py <cible.zip> [draft]`
- `bun scripts/test-document-queue-postgres.ts`, sur une base jetable, avec les deux rôles restreints
- Dossier extrait : `sha256sum -c SHA256SUMS`
