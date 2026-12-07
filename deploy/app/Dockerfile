FROM node:22-bookworm-slim AS nodebuild
FROM oven/bun:1.3.4-debian AS build
COPY --from=nodebuild /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 DATABASE_URL=file:/tmp/build.db
RUN bunx prisma generate && node node_modules/next/dist/bin/next build && cp -r .next/static .next/standalone/.next/ && cp -r public .next/standalone/

FROM oven/bun:1.3.4-debian AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=bun:bun /app/.next/standalone/ ./
COPY --from=build --chown=bun:bun /app/node_modules/.prisma/ ./node_modules/.prisma/
USER bun
EXPOSE 3000
CMD ["bun","server.js"]
