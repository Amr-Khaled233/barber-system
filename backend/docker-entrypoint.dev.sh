#!/bin/sh
set -e

echo "==> [dev] Waiting for PostgreSQL..."
until nc -z db 5432; do
  sleep 1
done
echo "==> [dev] PostgreSQL is up."

echo "==> [dev] Generating Prisma client..."
npx prisma generate

echo "==> [dev] Syncing schema to database..."
npx prisma db push --skip-generate --accept-data-loss

echo "==> [dev] Seeding database (idempotent)..."
node prisma/seed.js || echo "!! Seed skipped/failed — continuing."

echo "==> [dev] Starting API with hot reload..."
exec npx nodemon --legacy-watch --watch src --watch prisma src/server.js
