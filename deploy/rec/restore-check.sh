#!/usr/bin/env bash
# Dumps the REC database, restores it in a separate, empty PostgreSQL container without
# network access, and compares every table. Prints durations. Removes what it created.
set -euo pipefail
cd "$(dirname "$0")"
compose() { docker compose --env-file .env -f compose.yml "$@"; }
work=$(mktemp -d); target=tender360-restore-check-$$
cleanup() { docker rm -f -v "$target" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT
ms() { echo $(( $(date +%s%N) / 1000000 )); }

# One line per table: name, row count, digest of the ordered rows; then RLS state and policies.
cat > "$work/fingerprint.sql" <<'SQL'
\set ON_ERROR_STOP on
SELECT format('SELECT %L, count(*), coalesce(md5(string_agg(t::text, E''\n'' ORDER BY t::text)), ''empty'') FROM %I t', tablename, tablename)
  FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename \gexec
SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND relkind = 'r' ORDER BY relname;
SELECT tablename, policyname, cmd, roles, qual, with_check FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname;
SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants WHERE table_schema = 'public' AND grantee LIKE 'tender360\_%' AND grantee <> 'tender360_owner' ORDER BY 1, 2, 3;
SQL

# The fingerprint and the dump must describe the same moment.
compose stop -t 20 app worker documents >/dev/null 2>&1
t0=$(ms)
compose exec -T db pg_dump -U tender360_owner -d tender360 --format=custom > "$work/rec.dump"
t1=$(ms)
compose exec -T db psql -qAt -U tender360_owner -d tender360 < "$work/fingerprint.sql" > "$work/source.txt"
compose start app worker documents >/dev/null 2>&1

docker run -d --name "$target" --network none --memory 512m -e POSTGRES_USER=tender360_owner -e POSTGRES_PASSWORD=unused -e POSTGRES_DB=tender360 postgres:16 >/dev/null
# The image starts a temporary server first: wait for the final one, which is process 1.
until [ "$(docker exec "$target" cat /proc/1/comm)" = postgres ] && docker exec "$target" pg_isready -q -U tender360_owner -d tender360; do sleep 0.5; done
# Roles are global objects, absent from a database dump.
docker exec "$target" psql -q -U tender360_owner -d tender360 -c 'CREATE ROLE tender360_app NOLOGIN; CREATE ROLE tender360_worker NOLOGIN;'
t2=$(ms)
docker exec -i "$target" pg_restore --exit-on-error -U tender360_owner -d tender360 < "$work/rec.dump"
t3=$(ms)
docker exec -i "$target" psql -qAt -U tender360_owner -d tender360 < "$work/fingerprint.sql" > "$work/restored.txt"

diff "$work/source.txt" "$work/restored.txt"
tables=$(compose exec -T db psql -qAt -U tender360_owner -d tender360 -c "SELECT count(*) FROM pg_tables WHERE schemaname='public'")
rows=$(head -n "$tables" "$work/source.txt" | awk -F'|' '{ total += $2 } END { print total }')
echo "identical content: $tables tables, $rows rows, same row-level security, policies and grants"
echo "dump: $(stat -c %s "$work/rec.dump") bytes in $((t1 - t0)) ms; restore: $((t3 - t2)) ms"
