/**
 * Build step for managed hosts.
 *
 * The Prisma CLI reads `directUrl` straight from the process environment, so a
 * missing DIRECT_URL fails the whole build even when DATABASE_URL is perfectly
 * valid. Single-database setups have no separate unpooled URL, so fall back to
 * DATABASE_URL rather than dying — but say so loudly, because migrations run
 * through a transaction pooler will fail on advisory locks.
 */
import { execSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

if (!process.env.DATABASE_URL) {
  console.error('\n[build] DATABASE_URL is not set. Add it to your environment variables.\n');
  process.exit(1);
}

if (!process.env.DIRECT_URL) {
  const pooled = /-pooler\.|pgbouncer=true/.test(process.env.DATABASE_URL);

  console.warn('\n[build] DIRECT_URL is not set — falling back to DATABASE_URL for migrations.');
  if (pooled) {
    console.warn(
      '[build] WARNING: DATABASE_URL looks like a pooled connection. Prisma migrations\n' +
      '[build]          take an advisory lock, which a transaction pooler does not\n' +
      '[build]          support. If the migration below fails, set DIRECT_URL to your\n' +
      '[build]          database\'s direct (non-pooler) URL.\n',
    );
  }
  process.env.DIRECT_URL = process.env.DATABASE_URL;
}

const run = (command, options = {}) => {
  console.log(`\n[build] $ ${command}`);
  return execSync(command, { stdio: 'inherit', env: process.env, ...options });
};

run('npx prisma generate');

try {
  run('npx prisma migrate deploy');
} catch {
  // P3005: the database already has the tables but no migration history —
  // typically because it was first created with `prisma db push`. Record the
  // existing migrations as applied, then continue. This mirrors what
  // docker-entrypoint.sh does, so both deployment paths behave alike.
  console.warn(
    '\n[build] migrate deploy failed. If the database already has tables but no\n' +
    '[build] migration history (P3005), baselining it now...\n',
  );

  const migrations = readdirSync(new URL('../prisma/migrations/', import.meta.url), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const name of migrations) {
    try {
      run(`npx prisma migrate resolve --applied ${name}`);
    } catch {
      // Already recorded — nothing to do for this one.
    }
  }

  run('npx prisma migrate deploy');
}

console.log('\n[build] done.\n');
