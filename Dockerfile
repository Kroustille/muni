# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json yarn.lock ./
# The cache mount keeps Yarn's 1.4 GB download cache out of the layer.
RUN --mount=type=cache,target=/usr/local/share/.cache/yarn \
  corepack enable && yarn install --frozen-lockfile

# What `node dist/db/migrate.js` needs outside the Next bundle, in a stage of its own: npm run next
# to the standalone package.json installs every dependency of the app again (a 1.1 GB layer).
FROM base AS migrate-deps
WORKDIR /migrate
RUN npm install --no-save --no-package-lock kysely@0.29.6 pg@8.23.1

FROM deps AS builder
# One id per build (023): Next's build id and the revision of the pages the service worker
# stores. CI passes the commit it tested; without it, the build picks a random id.
ARG MUNI_BUILD_ID
COPY . .
RUN yarn build \
  && yarn build:migrations

FROM base AS runner
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/dist/db ./dist/db

# Migrations run via `node dist/db/migrate.js` (outside the Next bundle).
COPY --from=migrate-deps --chown=nextjs:nodejs /migrate/node_modules ./node_modules

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
