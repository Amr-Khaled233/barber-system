#!/bin/sh
set -e

echo "==> Waiting for PostgreSQL to accept connections..."
until nc -z db 5432; do
  sleep 1
done
echo "==> PostgreSQL is up."

echo "==> Applying database migrations..."
if [ -d "prisma/migrations" ] && [ "$(ls -A prisma/migrations 2>/dev/null)" ]; then
  # A database created by an earlier `prisma db push` already has the tables
  # but no migration history, which makes `migrate deploy` fail with P3005.
  # Baseline it once in that case, then continue normally.
  if ! npx prisma migrate deploy; then
    echo "!! migrate deploy failed — attempting to baseline an existing schema"
    for dir in prisma/migrations/*/; do
      name=$(basename "$dir")
      [ "$name" = "*" ] && continue
      npx prisma migrate resolve --applied "$name" || true
    done
    npx prisma migrate deploy
  fi
else
  npx prisma db push --skip-generate
fi

echo "==> Seeding database (idempotent)..."
node prisma/seed.js || echo "!! Seed skipped/failed — continuing."

echo "==> Starting API server..."
exec node src/server.js
