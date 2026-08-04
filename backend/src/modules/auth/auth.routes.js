import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';

import { rawPrisma } from '../../db/prisma.js';
import { runUnscoped } from '../../db/context.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  ttlToDate,
} from '../../auth/tokens.js';
import { resolvePermissions } from '../../auth/permissions.js';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, unauthorized, badRequest, conflict } from '../../utils/errors.js';
import { env } from '../../config/env.js';
import { recordAudit } from '../../services/audit.service.js';
import { sendPasswordResetEmail, mailerEnabled } from '../../services/mailer.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.isProd ? 20 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again later.' } },
});

const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isProd ? 5 : 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: { code: 'RATE_LIMITED', message: 'Too many reset requests. Try again later.' },
  },
});

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    fullNameAr: user.fullNameAr,
    phone: user.phone,
    role: user.role,
    status: user.status,
    language: user.language,
    theme: user.theme,
    branchId: user.branchId,
  };
}

async function issueSession(user, req) {
  const accessToken = signAccessToken({ sub: user.id, role: user.role });
  const refreshToken = signRefreshToken({ sub: user.id });

  await rawPrisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt: ttlToDate(env.jwt.refreshTtl),
      userAgent: req.headers['user-agent']?.slice(0, 255),
      ip: req.ip,
    },
  });

  return { accessToken, refreshToken };
}

async function branchesFor(user) {
  if (user.role === 'OWNER') {
    return rawPrisma.branch.findMany({
      where: { isActive: true },
      select: { id: true, name: true, nameAr: true, code: true, currency: true },
      orderBy: { name: 'asc' },
    });
  }
  if (!user.branchId) return [];
  const branch = await rawPrisma.branch.findUnique({
    where: { id: user.branchId },
    select: { id: true, name: true, nameAr: true, code: true, currency: true },
  });
  return branch ? [branch] : [];
}

// ---------------------------------------------------------------- POST /login
router.post(
  '/login',
  loginLimiter,
  validate(z.object({ email: z.string().email(), password: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    const user = await runUnscoped(() =>
      rawPrisma.user.findUnique({ where: { email: email.toLowerCase() } }),
    );

    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) throw unauthorized('Incorrect email or password');

    if (user.status === 'PENDING') {
      throw unauthorized('Your account is waiting for the owner to approve it');
    }
    if (user.status === 'SUSPENDED') throw unauthorized('Your account has been suspended');
    if (user.status === 'ARCHIVED') throw unauthorized('This account is no longer active');

    const { accessToken, refreshToken } = await issueSession(user, req);
    await rawPrisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    res.json({
      accessToken,
      refreshToken,
      user: publicUser(user),
      permissions: resolvePermissions(user.role),
      branches: await branchesFor(user),
    });
  }),
);

// -------------------------------------------------------------- POST /refresh
router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const token = req.body?.refreshToken ?? req.cookies?.refresh_token;
    if (!token) throw unauthorized('Missing refresh token');

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      throw unauthorized('Invalid refresh token');
    }

    const stored = await rawPrisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw unauthorized('Refresh token is no longer valid');
    }

    const user = await rawPrisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.status !== 'ACTIVE') throw unauthorized('Account is not active');

    // Rotate: the old token dies with the new one's birth.
    await rawPrisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    const tokens = await issueSession(user, req);

    res.json({ ...tokens, user: publicUser(user) });
  }),
);

// --------------------------------------------------------------- POST /logout
router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const token = req.body?.refreshToken ?? req.cookies?.refresh_token;
    if (token) {
      await rawPrisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    res.json({ success: true });
  }),
);

// ------------------------------------------------------------------- GET /me
router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await rawPrisma.user.findUnique({ where: { id: req.user.id } });
    res.json({
      user: publicUser(user),
      permissions: req.user.permissions,
      branches: await branchesFor(user),
    });
  }),
);

// ------------------------------------------------------- PATCH /me/preferences
router.patch(
  '/me/preferences',
  authenticate,
  validate(
    z.object({
      language: z.enum(['ar', 'en']).optional(),
      theme: z.enum(['light', 'dark', 'system']).optional(),
      fullName: z.string().min(3).max(120).optional(),
      fullNameAr: z.string().min(2).max(120).optional(),
      phone: z.string().min(6).max(30).optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const updated = await rawPrisma.user.update({ where: { id: req.user.id }, data: req.body });
    res.json({ user: publicUser(updated) });
  }),
);

// ========================================================= PASSWORD RESET

/**
 * Requesting a link always reports success, whether or not the address is
 * registered — otherwise this endpoint becomes a way to discover who has an
 * account.
 */
router.post(
  '/forgot-password',
  resetLimiter,
  validate(z.object({ email: z.string().email() })),
  asyncHandler(async (req, res) => {
    const email = req.body.email.toLowerCase();
    const ttl = env.passwordReset.ttlMinutes;

    const user = await runUnscoped(() => rawPrisma.user.findUnique({ where: { email } }));

    if (user && user.status === 'ACTIVE') {
      // Any earlier unused link stops working the moment a new one is issued.
      await rawPrisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      const token = crypto.randomBytes(32).toString('hex');
      await rawPrisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + ttl * 60_000),
          ip: req.ip,
        },
      });

      const resetUrl = `${env.appUrl}/reset-password?token=${token}`;

      try {
        await sendPasswordResetEmail({
          to: user.email,
          fullName: user.fullName,
          resetUrl,
          expiresInMinutes: ttl,
        });
      } catch (err) {
        console.error('[auth] failed to send reset email:', err.message);
      }

      await recordAudit({
        req: { ...req, user: { id: user.id, fullName: user.fullName } },
        action: 'auth.forgot_password',
        entityType: 'User',
        entityId: user.id,
      });
    }

    res.json({
      success: true,
      message: 'If that email is registered, a reset link is on its way.',
      // Local development has no inbox; say so rather than leaving the user
      // waiting for a mail that was only ever printed to the server log.
      emailDelivery: mailerEnabled ? 'sent' : 'console',
    });
  }),
);

router.post(
  '/reset-password',
  resetLimiter,
  validate(
    z.object({
      token: z.string().min(20),
      newPassword: z.string().min(8).max(72),
    }),
  ),
  asyncHandler(async (req, res) => {
    const { token, newPassword } = req.body;

    const record = await runUnscoped(() =>
      rawPrisma.passwordResetToken.findUnique({
        where: { tokenHash: hashToken(token) },
        include: { user: true },
      }),
    );

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw badRequest('This reset link is invalid or has expired. Request a new one.');
    }
    if (record.user.status !== 'ACTIVE') throw badRequest('This account is not active');

    await rawPrisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: await bcrypt.hash(newPassword, 10) },
      });
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });
      // Changing the password signs every existing session out.
      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    await recordAudit({
      req: { ...req, user: { id: record.userId, fullName: record.user.fullName } },
      action: 'auth.reset_password',
      entityType: 'User',
      entityId: record.userId,
    });

    res.json({ success: true, message: 'Password updated. You can sign in now.' });
  }),
);

/** Check a link before showing the form, so an expired one fails early. */
router.get(
  '/reset-password/:token',
  asyncHandler(async (req, res) => {
    const record = await runUnscoped(() =>
      rawPrisma.passwordResetToken.findUnique({
        where: { tokenHash: hashToken(req.params.token) },
        include: { user: { select: { email: true, fullName: true, status: true } } },
      }),
    );

    const valid =
      Boolean(record) &&
      !record.usedAt &&
      record.expiresAt >= new Date() &&
      record.user.status === 'ACTIVE';

    res.json({
      valid,
      // Enough to reassure the right person, not enough to enumerate accounts.
      email: valid ? record.user.email.replace(/^(.{2}).*(@.*)$/, '$1•••$2') : undefined,
    });
  }),
);

// ==================================================== CASHIER SIGN-UP

/**
 * Anyone can ask for a cashier account, but the account is created PENDING and
 * cannot log in until the owner approves it. Nothing here grants access — it
 * only queues a request.
 */
router.get(
  '/public/branches',
  asyncHandler(async (_req, res) => {
    const branches = await runUnscoped(() =>
      rawPrisma.branch.findMany({
        where: { isActive: true },
        select: { id: true, name: true, nameAr: true, city: true },
        orderBy: { name: 'asc' },
      }),
    );
    res.json({ branches });
  }),
);

router.post(
  '/register',
  loginLimiter,
  validate(
    z.object({
      fullName: z.string().min(3).max(120),
      fullNameAr: z.string().max(120).optional(),
      email: z.string().email(),
      phone: z.string().max(30).optional(),
      password: z.string().min(8).max(72),
      branchId: z.string().uuid(),
      requestNote: z.string().max(255).optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const email = req.body.email.toLowerCase();

    await runUnscoped(async () => {
      const branch = await rawPrisma.branch.findFirst({
        where: { id: req.body.branchId, isActive: true },
        select: { id: true },
      });
      if (!branch) throw badRequest('That branch is not accepting requests');

      const existing = await rawPrisma.user.findUnique({ where: { email } });
      if (existing) throw conflict('An account with this email already exists');

      await rawPrisma.user.create({
        data: {
          email,
          passwordHash: await bcrypt.hash(req.body.password, 10),
          fullName: req.body.fullName,
          fullNameAr: req.body.fullNameAr,
          phone: req.body.phone,
          requestNote: req.body.requestNote,
          role: 'CASHIER',
          status: 'PENDING',
          branchId: branch.id,
        },
      });
    });

    res.status(201).json({
      success: true,
      message: 'Your request was submitted and is waiting for the owner to approve it',
    });
  }),
);

export default router;
