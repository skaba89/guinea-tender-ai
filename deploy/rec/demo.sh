#!/usr/bin/env bash
# Creates the fictitious demonstration company and its accounts in the running REC.
# Safe to run again. Accounts are written to the directory given as argument.
#   deploy/rec/demo.sh /private/demo-accounts
set -euo pipefail
accounts=$(mkdir -p "${1:?accounts directory}" && cd "$1" && pwd)
cd "$(dirname "$0")"
set -a; . ./.env; set +a
docker run --rm --network tender360-rec_default --user "$(id -u):$(id -g)" --memory 512m -e HOME=/tmp -v "$accounts:/accounts" \
  -e DATABASE_URL="postgresql://tender360_web:$REC_APP_PASSWORD@db:5432/tender360" \
  -e WORKER_DATABASE_URL="postgresql://tender360_jobs:$REC_WORKER_PASSWORD@db:5432/tender360" \
  -e MFA_ENCRYPTION_KEY_HEX="$REC_MFA_KEY" \
  tender360-jobs:rec bun scripts/create-demo-company.ts --accounts-dir /accounts
