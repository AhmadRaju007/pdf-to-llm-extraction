# syntax=docker/dockerfile:1
# Targets: api, worker, migrate, web.  Build e.g.: docker build --target api -t lomi-api .

ARG NODE_IMAGE=node:24-slim

# ---------------------------------------------------------------- base
FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm COREPACK_HOME=/opt/corepack COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=true
ENV PATH=$PNPM_HOME:$PATH
# openssl: required by the Prisma query engine on slim images.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# pnpm version comes from "packageManager" in package.json; pre-fetch it so it also works offline/non-root.
COPY package.json /tmp/pm/package.json
RUN corepack enable && (cd /tmp/pm && corepack install) && rm -rf /tmp/pm \
 && npm install -g turbo@2.11.13 && npm cache clean --force
WORKDIR /app

# ---------------------------------------------------------------- generic prune + build
# One pair of stages per deployable, parameterised by the turbo package name.
FROM base AS prune-api
COPY . .
RUN turbo prune @lomi/api --docker

FROM base AS prune-worker
COPY . .
RUN turbo prune @lomi/worker --docker

FROM base AS prune-db
COPY . .
RUN turbo prune @lomi/db --docker

FROM base AS prune-web
COPY . .
# web imports @lomi/core from source via a path alias (not a declared dependency), so keep it in the pruned tree.
RUN turbo prune @lomi/web --docker

FROM base AS build-api
COPY --from=prune-api /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune-api /app/out/full/ .
COPY tsconfig.base.json ./
RUN turbo run build --filter=@lomi/api

FROM base AS build-worker
COPY --from=prune-worker /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune-worker /app/out/full/ .
COPY tsconfig.base.json ./
RUN turbo run build --filter=@lomi/worker

FROM base AS build-db
COPY --from=prune-db /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune-db /app/out/full/ .
COPY tsconfig.base.json ./
RUN turbo run build --filter=@lomi/db

FROM base AS build-web
COPY --from=prune-web /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune-web /app/out/full/ .
COPY tsconfig.base.json ./
# Baked into the static bundle at build time.
ARG VITE_API_URL=http://localhost:3001
ENV VITE_API_URL=$VITE_API_URL
RUN turbo run build --filter=@lomi/web

# ---------------------------------------------------------------- runtime: api
# Runtime keeps the pnpm workspace layout (node_modules symlinks into .pnpm), so the whole build tree is copied.
FROM ${NODE_IMAGE} AS runtime-base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app

FROM runtime-base AS api
COPY --from=build-api --chown=node:node /app /app
USER node
WORKDIR /app/apps/api
ENV PORT=3001
EXPOSE 3001
CMD ["node", "dist/main.js"]

# ---------------------------------------------------------------- runtime: worker
FROM runtime-base AS worker
COPY --from=build-worker --chown=node:node /app /app
USER node
WORKDIR /app/apps/worker
# node is PID 1 and handles SIGTERM itself (releases in-flight versions).
CMD ["node", "dist/main.js"]

# ---------------------------------------------------------------- runtime: migrate (migrate deploy, then seed, then exit)
FROM runtime-base AS migrate
COPY --from=build-db --chown=node:node /app /app
COPY --chown=node:node fixtures /app/fixtures
USER node
WORKDIR /app/packages/db
ENV FIXTURES_DIR=/app/fixtures
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/seed.js"]

# ---------------------------------------------------------------- runtime: web (static files via nginx)
FROM nginx:1.29-alpine AS web
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build-web /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
