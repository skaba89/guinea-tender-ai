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

## Rotation des clés

1. Ajouter la nouvelle clé à `VAULT_KEYS`, désigner `VAULT_CURRENT_KEY`, redémarrer l'application. Les anciennes clés restent dans la liste.
2. `bun scripts/vault-maintenance.ts rotate`, interruptible et reprenable : la copie rechiffrée est relue avant que la ligne change, et l'ancienne copie est conservée.
3. `bun scripts/vault-maintenance.ts verify`, puis une sauvegarde.
4. `bun scripts/vault-maintenance.ts purge` retire les fichiers qu'aucune ligne ne désigne. La commande refuse d'agir si une seule version ne s'ouvre pas.
5. Retirer l'ancienne clé au bout de 30 jours au moins : les documents produits par `/workspace/proposals` sont chiffrés avec le même trousseau, ne sont pas rechiffrés, et sont effacés après ce délai. Gardez-la plus longtemps si des sauvegardes antérieures doivent rester lisibles.

Ces commandes exigent `ADMIN_DATABASE_URL` : les rôles web et worker ne peuvent pas modifier une version enregistrée.

## Sauvegarde et restauration

```bash
scripts/vault-backup.sh /sauvegardes/AAAA-MM-JJ     # base, puis fichiers, puis empreintes
scripts/vault-restore.sh /sauvegardes/AAAA-MM-JJ    # base et répertoire cibles VIDES
bun scripts/vault-maintenance.ts verify             # ouvre chaque fichier et compare son SHA-256
```

Ne lancez pas `purge` pendant une sauvegarde. L'archive n'est pas chiffrée pour la partie base de données : protégez-la. Elle ne contient pas les clés.
