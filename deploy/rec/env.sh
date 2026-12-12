# Source from the repository root to run an operator command against the local REC:
#   . deploy/rec/env.sh && bun scripts/create-demo-company.ts --accounts-dir ~/demo-accounts
set -a; . deploy/rec/.env; set +a
rec_db() { echo "postgresql://$1:$2@127.0.0.1:${REC_DB_PORT:-55475}/tender360"; }
export ADMIN_DATABASE_URL=$(rec_db tender360_owner "$REC_OWNER_PASSWORD")
export DATABASE_URL=$(rec_db tender360_web "$REC_APP_PASSWORD")
export WORKER_DATABASE_URL=$(rec_db tender360_jobs "$REC_WORKER_PASSWORD")
export MFA_ENCRYPTION_KEY_HEX=$REC_MFA_KEY
