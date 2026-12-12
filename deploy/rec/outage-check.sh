#!/usr/bin/env bash
# Stops the REC database while the application runs, then starts it again. Checks that the
# process stays alive, says it is not ready, refuses cleanly, and recovers by itself.
set -euo pipefail
cd "$(dirname "$0")"
compose() { docker compose --env-file .env -f compose.yml "$@"; }
url=http://127.0.0.1:${REC_APP_PORT:-3302}
status() { curl -s -o /dev/null -m 20 -w '%{http_code}' "$url$1" || true; }
expect() { local got; got=$(status "$1"); echo "$3 $1: $got"; [ "$got" = "$2" ] || { echo "expected $2" >&2; exit 1; }; }
restarts() { docker inspect -f '{{.RestartCount}}' "$(compose ps -q app)"; }

before=$(restarts)
expect /api/ready 200 'before'
compose stop -t 20 db >/dev/null 2>&1
expect /api/health 200 'database stopped'
expect /api/ready 503 'database stopped'
expect '/login' 200 'database stopped'
compose start db >/dev/null 2>&1
started=$(date +%s%N)
until [ "$(status /api/ready)" = 200 ]; do
  [ $(( ($(date +%s%N) - started) / 1000000000 )) -lt 60 ] || { echo 'not ready after 60 s' >&2; exit 1; }
  sleep 0.2
done
echo "recovered without a restart in $(( ($(date +%s%N) - started) / 1000000 )) ms after the database start"
[ "$(restarts)" = "$before" ]
