#!/usr/bin/env bash
# Starts the isolated REC on 127.0.0.1 and waits until it is ready. The first run
# generates deploy/rec/.env with random passwords and keys (mode 0600, git-ignored).
#   deploy/rec/up.sh            build the images, start, wait
#   deploy/rec/up.sh --no-build start with the images already built
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  (umask 077; {
    for name in REC_OWNER_PASSWORD REC_APP_PASSWORD REC_WORKER_PASSWORD; do echo "$name=$(openssl rand -hex 24)"; done
    for name in REC_MFA_KEY REC_LOGIN_RATE_KEY REC_VAULT_KEY; do echo "$name=$(openssl rand -hex 32)"; done
    echo "REC_ENABLE_LOGIN=true"
  } > .env)
  echo "Generated $(pwd)/.env"
fi
compose() { docker compose --env-file .env -f compose.yml "$@"; }
[ "${1:-}" = --no-build ] || compose build
compose up -d --no-build --wait --wait-timeout 180
compose ps --format 'table {{.Service}}\t{{.Status}}'
