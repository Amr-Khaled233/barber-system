import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function signAccessToken(payload) {
  return jwt.sign(payload, env.jwt.accessSecret, {
    expiresIn: env.jwt.accessTtl,
    issuer: 'barber-system',
  });
}

export function signRefreshToken(payload) {
  return jwt.sign(payload, env.jwt.refreshSecret, {
    expiresIn: env.jwt.refreshTtl,
    issuer: 'barber-system',
    // `iat` only has second resolution, so signing the same payload twice
    // within one second produces a byte-identical token — and its hash then
    // collides with the unique index on refresh_tokens, failing the second
    // login with a baffling 409. A per-token id keeps every issuance distinct.
    jwtid: crypto.randomUUID(),
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwt.accessSecret, { issuer: 'barber-system' });
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwt.refreshSecret, { issuer: 'barber-system' });
}

/** Refresh tokens are stored hashed so a DB leak can't be replayed. */
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function ttlToDate(ttl) {
  const match = /^(\d+)([smhd])$/.exec(ttl);
  if (!match) return new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const [, amount, unit] = match;
  const ms = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit];
  return new Date(Date.now() + Number(amount) * ms);
}
