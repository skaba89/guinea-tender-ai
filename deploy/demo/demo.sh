#!/usr/bin/env bash
# Operator commands of the client demonstration. See deploy/demo/README.md.
# Secrets, accounts and backups live in DEMO_HOME, outside the repository.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/../.." && pwd)
export DEMO_HOME=${DEMO_HOME:-$HOME/tender360-demo}
case "$(realpath -m "$DEMO_HOME")/" in "$repo"/*) echo 'DEMO_HOME must be outside the repository' >&2; exit 1 ;; esac
env_file=$DEMO_HOME/demo.env
export DEMO_UID DEMO_GID; DEMO_UID=$(id -u); DEMO_GID=$(id -g)

die() { echo "$*" >&2; exit 1; }
compose() { docker compose --env-file "$env_file" -f "$here/compose.yml" "$@"; }
task() { compose run --rm -T "$@"; }
use_release() {
  [[ "$1" =~ ^[0-9a-f]{40}$ ]] || die 'a full commit SHA is required'
  docker image inspect "tender360-demo-web:$1" "tender360-demo-jobs:$1" "tender360-demo-render:$1" >/dev/null 2>&1 || die "images of $1 not found: run $0 build on that commit"
  export TENDER360_RELEASE=$1
}
current_release() { [ -f "$DEMO_HOME/release" ] || die 'nothing deployed yet'; use_release "$(cat "$DEMO_HOME/release")"; }
record_release() {
  if [ -f "$DEMO_HOME/release" ] && [ "$(cat "$DEMO_HOME/release")" != "$1" ]; then cp "$DEMO_HOME/release" "$DEMO_HOME/previous-release"; fi
  echo "$1" > "$DEMO_HOME/release"
}
start() { compose up -d --no-build --wait --wait-timeout 180 tender360-web tender360-demo-worker tender360-demo-render tender360-demo-documents; }
backup() {
  local dir; dir=$DEMO_HOME/backups/$(date -u +%Y%m%dT%H%M%SZ)
  (umask 077; mkdir -p "$dir")
  # Written under another name first: an interrupted backup must not look complete.
  (umask 077
   compose exec -T tender360-demo-db pg_dump -U tender360_owner -d tender360 --format=custom > "$dir/database.partial"
   docker run --rm --network none --memory 128m -v tender360-demo_vault:/vault:ro postgres:16 tar -C /vault -cf - . > "$dir/vault.partial")
  mv "$dir/database.partial" "$dir/database.dump"; mv "$dir/vault.partial" "$dir/vault.tar"
  echo "$TENDER360_RELEASE" > "$dir/release"
  echo "Backup written to $dir"
}

command=${1:-}; shift || true
case "$command" in
  configure) # configure <origin>
    origin=${1:-}; [[ "$origin" =~ ^https://[a-z0-9.-]+(:[0-9]+)?$ ]] || die 'usage: demo.sh configure https://host (no path, no final slash)'
    [ ! -e "$env_file" ] || die "$env_file already exists: new keys would make the existing data unreadable"
    (umask 077; mkdir -p "$DEMO_HOME/accounts" "$DEMO_HOME/backups"
     { echo "APP_ORIGIN=$origin"
       for name in DEMO_OWNER_PASSWORD DEMO_WEB_PASSWORD DEMO_WORKER_PASSWORD; do echo "$name=$(openssl rand -hex 24)"; done
       for name in DEMO_MFA_KEY DEMO_LOGIN_RATE_KEY DEMO_VAULT_KEY; do echo "$name=$(openssl rand -hex 32)"; done
     } > "$env_file")
    echo "Generated $env_file" ;;
  build)
    [ -z "$(git -C "$repo" status --porcelain)" ] || die 'uncommitted changes: the image would not match its SHA'
    sha=$(git -C "$repo" rev-parse HEAD)
    for target in jobs:jobs runtime:web; do
      nice -n 15 docker build --target "${target%%:*}" --label "org.opencontainers.image.revision=$sha" -t "tender360-demo-${target##*:}:$sha" -f "$repo/deploy/app/Dockerfile" "$repo"
    done
    nice -n 15 docker build --label "org.opencontainers.image.revision=$sha" -t "tender360-demo-render:$sha" -f "$repo/deploy/document-worker/Dockerfile" "$repo"
    echo "Built $sha" ;;
  export) # export <file>: the images of the current commit, to install them on another machine
    file=${1:-}; [ -n "$file" ] && [ ! -e "$file" ] || die 'usage: demo.sh export <new file.tar.gz>'
    use_release "$(git -C "$repo" rev-parse HEAD)"
    docker save "tender360-demo-web:$TENDER360_RELEASE" "tender360-demo-jobs:$TENDER360_RELEASE" "tender360-demo-render:$TENDER360_RELEASE" | gzip > "$file.partial"
    mv "$file.partial" "$file"; echo "Images of $TENDER360_RELEASE written to $file" ;;
  import) # import <file>: spares this machine the build
    [ -f "${1:-}" ] || die 'usage: demo.sh import <file.tar.gz>'
    docker load --input "$1"; use_release "$(git -C "$repo" rev-parse HEAD)" ;;
  deploy) # deploy [sha]: backup, migrations as the owner, roles, then the new containers
    use_release "${1:-$(git -C "$repo" rev-parse HEAD)}"
    compose up -d --no-build --wait --wait-timeout 120 tender360-demo-db
    if [ -f "$DEMO_HOME/release" ]; then backup; fi
    task migrate; task roles
    start; record_release "$TENDER360_RELEASE"
    echo "Deployed $TENDER360_RELEASE" ;;
  rollback) # rollback [sha]: earlier images on the current database, no migration
    target=${1:-$(cat "$DEMO_HOME/previous-release" 2>/dev/null || true)}; [ -n "$target" ] || die 'no previous release recorded'
    use_release "$target"; start; record_release "$target"
    echo "Rolled back to $target" ;;
  accounts) current_release; mkdir -p "$DEMO_HOME/accounts"; task accounts ;;
  collect) current_release; task collect ;;
  backup) current_release; backup ;;
  restore) # restore <backup directory>: replaces the database and the vault
    dir=${1:-}; [ -f "$dir/database.dump" ] && [ -f "$dir/vault.tar" ] || die 'usage: demo.sh restore <backup directory>'
    use_release "$(cat "$dir/release")"
    compose up -d --no-build --wait --wait-timeout 120 tender360-demo-db
    compose stop tender360-web tender360-demo-worker tender360-demo-documents
    compose exec -T tender360-demo-db pg_restore --single-transaction --exit-on-error --clean --if-exists -U tender360_owner -d tender360 < "$dir/database.dump"
    docker run --rm -i --network none --memory 128m -v tender360-demo_vault:/vault postgres:16 sh -c 'find /vault -mindepth 1 -delete && tar -C /vault -xpf -' < "$dir/vault.tar"
    start; record_release "$TENDER360_RELEASE"
    echo "Restored $dir" ;;
  reset) # erases the work done in the demonstration company; keeps accounts and notices
    current_release; backup
    compose stop tender360-web tender360-demo-documents
    if ! compose exec -T tender360-demo-db psql -q -U tender360_owner -d tender360 < "$here/reset.sql"; then start; die 'reset refused'; fi
    docker run --rm --network none --memory 128m -v tender360-demo_vault:/vault -v tender360-demo_documents:/documents postgres:16 find /vault /documents -mindepth 1 -delete
    task accounts; start ;;
  status) current_release; echo "Release $TENDER360_RELEASE"; compose ps --format 'table {{.Service}}\t{{.Status}}'
    docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}' $(compose ps -q)
    docker image ls --filter reference='tender360-demo-*' --format 'table {{.Repository}}\t{{.Tag}}\t{{.Size}}'
    du -sh "$DEMO_HOME/backups"; df -h --output=avail "$DEMO_HOME" | sed 's/Avail/Free disk/' ;;
  logs) current_release; compose logs --tail 200 "$@" ;;
  *) die 'usage: demo.sh configure|build|export|import|deploy|rollback|accounts|collect|backup|restore|reset|status|logs' ;;
esac
