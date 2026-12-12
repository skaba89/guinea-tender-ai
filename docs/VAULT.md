# Coffre-fort documentaire

Page `/workspace/vault`. Lecture : `vault:read` (propriétaire, approbateur, membre). Dépôt, remplacement, archivage : `vault:write` (propriétaire, membre). Un lecteur (`viewer`) n'a aucun accès.

## Stockage

- Métadonnées : `VaultDocument` et `VaultDocumentVersion` (PostgreSQL, RLS).
- Fichiers : `VAULT_STORAGE_ROOT`, chiffrés en AES-256-GCM. L'identité authentifiée du fichier comprend l'entreprise, la version et l'identifiant de clé : un fichier déplacé, échangé ou altéré ne s'ouvre pas.
- Le type est déterminé par le contenu (PDF, PNG, JPEG, DOCX et XLSX sans macro), 10 Mo par fichier, 1 Go par entreprise. Il n'y a pas d'analyse antivirus.
- Le journal d'audit reçoit chaque dépôt, remplacement, modification, archivage, téléchargement et échec d'ouverture.

## Configuration

| Variable | Contenu |
|---|---|
| `VAULT_STORAGE_ROOT` | répertoire privé absolu, sur un disque persistant |
| `VAULT_KEYS` | `identifiant:64 caractères hexadécimaux`, séparés par des virgules |
| `VAULT_CURRENT_KEY` | identifiant de la clé des nouveaux fichiers |

Sans ces variables, les routes répondent 503. Une clé perdue rend ses fichiers définitivement illisibles : conservez le trousseau hors du serveur et séparément des sauvegardes.

Chaque version porte l'identifiant de sa clé : une nouvelle clé peut devenir courante sans rendre les anciens fichiers illisibles, tant que l'ancienne reste dans la liste. Sauvegardez ensemble la base et `VAULT_STORAGE_ROOT`.
