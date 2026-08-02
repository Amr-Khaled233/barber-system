# =============================================================
#  Backend Dockerfile — multi-stage
#  targets:  deps -> development | build -> production
# =============================================================

# ---------- Stage 1: shared dependency layer ----------
FROM node:20-alpine AS deps
WORKDIR /app
RUN apk add --no-cache openssl netcat-openbsd
COPY package*.json ./
# The schema must be present before `npm install`, because the postinstall
# hook (needed so Vercel regenerates the client on cached installs) runs
# `prisma generate` and would otherwise fail here.
COPY prisma ./prisma
RUN npm install


# ---------- Stage 2: development (hot reload) ----------
FROM node:20-alpine AS development
WORKDIR /app
ENV NODE_ENV=development
RUN apk add --no-cache openssl netcat-openbsd
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 4000
CMD ["sh", "./docker-entrypoint.dev.sh"]


# ---------- Stage 3: production build (prune dev deps) ----------
FROM node:20-alpine AS build
WORKDIR /app
RUN apk add --no-cache openssl
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm prune --omit=dev


# ---------- Stage 4: production runtime (slim) ----------
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache openssl netcat-openbsd

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/src ./src
COPY --from=build /app/docker-entrypoint.sh ./docker-entrypoint.sh

RUN chmod +x ./docker-entrypoint.sh \
    && addgroup -S app && adduser -S app -G app \
    && chown -R app:app /app
USER app

EXPOSE 4000
CMD ["sh", "./docker-entrypoint.sh"]
