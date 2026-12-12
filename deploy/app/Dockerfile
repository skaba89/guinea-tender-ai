# One image definition for the PostgreSQL application. Targets:
#   jobs     migrations and background worker (full dependencies)
#   runtime  web server (default, last stage)
FROM node:22-bookworm-slim AS node

FROM oven/bun:1.3.4-debian AS deps
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY package.json bun.lock ./
COPY scripts/bun-install.sh scripts/
RUN bash scripts/bun-install.sh

FROM deps AS jobs
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN bash scripts/pg-schema.sh && DATABASE_URL=postgresql://build:build@localhost:5432/build bunx prisma generate --schema prisma/postgres/schema.prisma
USER bun
CMD ["bun", "scripts/worker.ts"]

FROM jobs AS build
USER root
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
RUN node node_modules/next/dist/bin/next build && cp -r .next/static .next/standalone/.next/ && cp -r public .next/standalone/

# Served by Node.js: Bun 1.3.4 cannot load the page renderer of Next.js 16.5.
FROM oven/bun:1.3.4-debian AS runtime
COPY --from=node /usr/local/bin/node /usr/local/bin/node
# Security updates published since the base image was built.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=bun:bun /app/.next/standalone/ ./
COPY --from=build --chown=bun:bun /app/node_modules/.prisma/ ./node_modules/.prisma/
# A named volume mounted here takes this owner.
RUN mkdir -p /data/vault /data/documents && chown bun:bun /data/vault /data/documents && chmod 700 /data/vault /data/documents
USER bun
EXPOSE 3000
CMD ["node", "server.js"]
