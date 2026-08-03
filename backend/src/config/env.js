import dotenv from 'dotenv';

dotenv.config();

// Prisma resolves `directUrl` straight from the process environment. Single
// database setups (local, Docker) have no separate unpooled URL, so mirror
// DATABASE_URL into it before any Prisma client is constructed.
if (!process.env.DIRECT_URL && process.env.DATABASE_URL) {
  process.env.DIRECT_URL = process.env.DATABASE_URL;
}

function required(key, fallback) {
  const value = process.env[key] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  // Managed hosts (Vercel services, Render, Railway, Fly) inject PORT and
  // expect the server to bind to it; API_PORT is our own local convention.
  port: Number(process.env.PORT ?? process.env.API_PORT ?? 4000),

  databaseUrl: required('DATABASE_URL'),
  // Falls back to the pooled URL so a single-database setup needs no extra config.
  directUrl: process.env.DIRECT_URL ?? process.env.DATABASE_URL,

  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET', 'dev_access_secret_change_me_please_32chars'),
    refreshSecret: required('JWT_REFRESH_SECRET', 'dev_refresh_secret_change_me_please_32chars'),
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL ?? '7d',
  },

  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),

  seed: {
    ownerEmail: process.env.SEED_OWNER_EMAIL ?? 'owner@barber.local',
    ownerPassword: process.env.SEED_OWNER_PASSWORD ?? 'Owner@1234',
    defaultPassword: process.env.SEED_DEFAULT_PASSWORD ?? 'Pass@1234',
  },

  // Where password-reset links point. Must be the public URL of the frontend.
  appUrl: (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/+$/, ''),

  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? process.env.SMTP_USER ?? 'no-reply@barber.local',
  },

  passwordReset: {
    ttlMinutes: Number(process.env.PASSWORD_RESET_TTL_MINUTES ?? 60),
  },
};
