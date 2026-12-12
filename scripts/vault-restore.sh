#!/usr/bin/env bash
# Restores a backup made by vault-backup.sh into an EMPTY database and an EMPTY directory.
#   ADMIN_DATABASE_URL=<target> VAULT_STORAGE_ROOT=<target> scripts/vault-restore.sh /backups/2026-12-12
# Then prove it: bun scripts/vault-maintenance.ts verify (opens every file, compares digests).
set -euo pipefail
umask 077
source=$(realpath "${1:?Usage: vault-restore.sh <backup directory>}")
: "${ADMIN_DATABASE_URL:?}" "${VAULT_STORAGE_ROOT:?}"
(cd "$source" && sha256sum --check --strict SHA256SUMS)
mkdir -p "$VAULT_STORAGE_ROOT"
[ -z "$(ls -A "$VAULT_STORAGE_ROOT")" ] || { echo 'Refused: the target directory is not empty' >&2; exit 1; }
tables=$(psql "$ADMIN_DATABASE_URL" -XAtc "SELECT count(*) FROM pg_tables WHERE schemaname='public'")
[ "$tables" = 0 ] || { echo 'Refused: the target database is not empty' >&2; exit 1; }
# Policies and grants name these groups, which belong to the cluster and not to the dump.
psql "$ADMIN_DATABASE_URL" -Xq -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tender360_app') THEN CREATE ROLE tender360_app NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tender360_worker') THEN CREATE ROLE tender360_worker NOLOGIN; END IF;
END $$;
SQL
pg_restore --exit-on-error --no-owner --dbname="$ADMIN_DATABASE_URL" "$source/database.dump"
tar --extract --no-same-owner --file="$source/vault.tar" -C "$VAULT_STORAGE_ROOT"
echo 'Restored. Now run: bun scripts/vault-maintenance.ts verify'
