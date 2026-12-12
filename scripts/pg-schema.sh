#!/usr/bin/env bash
# Writes the PostgreSQL variant of the Prisma schema next to its migrations.
# prisma/schema.prisma stays the single source; the generated file is git-ignored.
set -euo pipefail
cd "$(dirname "$0")/.."
sed 's/provider = "sqlite"/provider = "postgresql"/' prisma/schema.prisma > prisma/postgres/schema.prisma
grep -q 'provider = "postgresql"' prisma/postgres/schema.prisma
echo prisma/postgres/schema.prisma
