# Build context is the repo root (see docker-compose.yml).
FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
# Manifests first so the dependency layer is cached until a package.json or the lockfile changes.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter "@jobhunt/api..."
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @jobhunt/shared build \
 && pnpm --filter @jobhunt/api exec prisma generate \
 && pnpm --filter @jobhunt/api build

FROM build AS runtime
ENV NODE_ENV=production
WORKDIR /repo/apps/api
USER node
EXPOSE 3001
# Apply pending migrations, then start. The prisma CLI from the build stage is used directly so
# corepack does not have to download pnpm again for the node user.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]
