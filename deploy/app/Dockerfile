FROM oven/bun:1.3.4-debian AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 DATABASE_URL=file:/tmp/build.db
RUN bunx prisma generate && bun run build

FROM oven/bun:1.3.4-debian AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=bun:bun /app/.next/standalone/ ./
COPY --from=build --chown=bun:bun /app/node_modules/.prisma/ ./node_modules/.prisma/
USER bun
EXPOSE 3000
CMD ["bun","server.js"]
