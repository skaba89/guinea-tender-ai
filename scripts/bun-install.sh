#!/usr/bin/env bash
# bun install --frozen-lockfile, retried only when the npm registry fails for a
# transient reason. Any other failure (lockfile out of date, unknown package) stops at once.
set -uo pipefail
for attempt in 1 2 3; do
  log=$(bun install --frozen-lockfile 2>&1) && { printf '%s\n' "$log"; exit 0; }
  printf '%s\n' "$log"
  grep -qE '\b(409|429|50[0234])\b|ECONNRESET|ETIMEDOUT|ConnectionClosed|ConnectionRefused' <<<"$log" || exit 1
  [ "$attempt" = 3 ] && break
  echo "Registry error, attempt $attempt of 3 failed; waiting $((attempt * 20)) s." >&2
  sleep $((attempt * 20))
done
exit 1
