#!/bin/sh
set -e

echo "==> Waiting for PostgreSQL to accept connections..."
until nc -z db 5432; do
  sleep 1
done
echo "==> PostgreSQL is up."

echo "==> Applying database schema..."
# `migrate deploy` when migrations exist, otherwise sync the schema directly.
if [ -d "prisma/migrations" ] && [ "$(ls -A prisma/migrations 2>/dev/null)" ]; then
  npx prisma migrate deploy
else
  npx prisma db push --skip-generate
fi

echo "==> Seeding database (idempotent)..."
node prisma/seed.js || echo "!! Seed skipped/failed — continuing."

echo "==> Starting API server..."
exec node src/server.js
