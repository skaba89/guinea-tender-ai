#!/usr/bin/env bash
# Backs up the database and the encrypted vault files together.
#   ADMIN_DATABASE_URL=... VAULT_STORAGE_ROOT=... scripts/vault-backup.sh /backups/2026-12-12
# The database is dumped first: every file it names is already on disk by then. Do not
# run `vault-maintenance purge` during a backup. The keys (VAULT_KEYS) are NOT included:
# keep them in a separate place, without them the files cannot be opened.
set -euo pipefail
umask 077
destination=${1:?Usage: vault-backup.sh <new directory>}
: "${ADMIN_DATABASE_URL:?}" "${VAULT_STORAGE_ROOT:?}"
mkdir "$destination"
pg_dump --format=custom --file="$destination/database.dump" "$ADMIN_DATABASE_URL"
tar --create --exclude='*.tmp' --file="$destination/vault.tar" -C "$VAULT_STORAGE_ROOT" .
cd "$destination"
sha256sum database.dump vault.tar > SHA256SUMS
echo "Backup written to $destination"
