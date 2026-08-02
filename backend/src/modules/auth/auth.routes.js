import { Router } from 'express';
import bcrypt from 'bcryptjs';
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
import { notifyMany, branchManagerIds } from '../../services/notification.service.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: env.isProd ? 20 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again later.' } },
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const applySchema = z.object({
  branchId: z.string().uuid(),
  fullName: z.string().min(3).max(120),
  email: z.string().email(),
  phone: z.string().min(6).max(30).optional(),
  password: z.string().min(8).max(72),
  yearsExp: z.coerce.number().int().min(0).max(60).optional(),
  message: z.string().max(500).optional(),
});

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    fullNameAr: user.fullNameAr,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    role: user.role,
    status: user.status,
    language: user.language,
    theme: user.theme,
    primaryBranchId: user.primaryBranchId,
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

// ---------------------------------------------------------------- POST /login
router.post(
  '/login',
  loginLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    const user = await runUnscoped(() =>
      rawPrisma.user.findUnique({
        where: { email: email.toLowerCase() },
        include: {
          memberships: { include: { branch: { select: { id: true, name: true, nameAr: true, code: true } } } },
          extraPermissions: true,
          primaryBranch: { select: { id: true, name: true, nameAr: true, code: true, currency: true } },
        },
      }),
    );

    // Constant-ish response regardless of which half failed.
    const ok = user && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) throw unauthorized('Incorrect email or password');

    if (user.status === 'PENDING') {
      throw unauthorized('Your join request is still awaiting approval by the branch manager');
    }
    if (user.status === 'SUSPENDED') throw unauthorized('Your account has been suspended');
    if (user.status === 'ARCHIVED') throw unauthorized('This account is no longer active');

    const { accessToken, refreshToken } = await issueSession(user, req);
    await rawPrisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const branches = user.role === 'SUPER_ADMIN'
      ? await rawPrisma.branch.findMany({
          where: { isActive: true },
          select: { id: true, name: true, nameAr: true, code: true, currency: true },
          orderBy: { name: 'asc' },
        })
      : [
          ...new Map(
            [
              ...(user.primaryBranch ? [user.primaryBranch] : []),
              ...user.memberships.map((m) => m.branch),
            ].map((b) => [b.id, b]),
          ).values(),
        ];

    await recordAudit({
      req: { ...req, user: { id: user.id, fullName: user.fullName } },
      action: 'auth.login',
      entityType: 'User',
      entityId: user.id,
      branchId: user.primaryBranchId,
    });

    res.json({
      accessToken,
      refreshToken,
      user: publicUser(user),
      permissions: resolvePermissions(user.role, user.extraPermissions),
      branches,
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
    const branches = req.user.isSuperAdmin
      ? await rawPrisma.branch.findMany({
          where: { isActive: true },
          select: { id: true, name: true, nameAr: true, code: true, currency: true },
          orderBy: { name: 'asc' },
        })
      : await rawPrisma.branch.findMany({
          where: { id: { in: req.user.allowedBranchIds ?? [] } },
          select: { id: true, name: true, nameAr: true, code: true, currency: true },
          orderBy: { name: 'asc' },
        });

    res.json({
      user: {
        id: req.user.id,
        email: req.user.email,
        fullName: req.user.fullName,
        fullNameAr: req.user.fullNameAr,
        avatarUrl: req.user.avatarUrl,
        role: req.user.role,
        status: req.user.status,
        language: req.user.language,
        theme: req.user.theme,
        primaryBranchId: req.user.primaryBranchId,
      },
      permissions: req.user.permissions,
      branches,
    });
  }),
);

// ------------------------------------------------------- PATCH /me/preferences
const prefsSchema = z.object({
  language: z.enum(['ar', 'en']).optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  fullName: z.string().min(3).max(120).optional(),
  fullNameAr: z.string().min(2).max(120).optional(),
  phone: z.string().min(6).max(30).optional(),
  avatarUrl: z.string().url().max(500).optional().or(z.literal('')),
});

router.patch(
  '/me/preferences',
  authenticate,
  validate(prefsSchema),
  asyncHandler(async (req, res) => {
    const updated = await rawPrisma.user.update({
      where: { id: req.user.id },
      data: req.body,
    });
    res.json({ user: publicUser(updated) });
  }),
);

// ------------------------------------------------------ PATCH /me/password
const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(72),
});

router.patch(
  '/me/password',
  authenticate,
  validate(passwordSchema),
  asyncHandler(async (req, res) => {
    const user = await rawPrisma.user.findUnique({ where: { id: req.user.id } });
    const ok = await bcrypt.compare(req.body.currentPassword, user.passwordHash);
    if (!ok) throw badRequest('Current password is incorrect');

    await rawPrisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(req.body.newPassword, 10) },
    });
    // Force re-login everywhere else.
    await rawPrisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await recordAudit({ req, action: 'auth.password_change', entityType: 'User', entityId: user.id });
    res.json({ success: true });
  }),
);

// ------------------------------------------- POST /apply  (barber self-signup)
router.post(
  '/apply',
  loginLimiter,
  validate(applySchema),
  asyncHandler(async (req, res) => {
    const { branchId, fullName, email, phone, password, yearsExp, message } = req.body;
    const normalizedEmail = email.toLowerCase();

    const result = await runUnscoped(async () => {
      const branch = await rawPrisma.branch.findFirst({
        where: { id: branchId, isActive: true },
        select: { id: true, name: true, nameAr: true },
      });
      if (!branch) throw badRequest('This branch is not accepting applications');

      const existing = await rawPrisma.user.findUnique({ where: { email: normalizedEmail } });
      if (existing) throw conflict('An account with this email already exists');

      // Create the account in PENDING state — it cannot log in until approved.
      const user = await rawPrisma.user.create({
        data: {
          email: normalizedEmail,
          passwordHash: await bcrypt.hash(password, 10),
          fullName,
          phone,
          role: 'BARBER',
          status: 'PENDING',
          primaryBranchId: branch.id,
        },
      });

      const request = await rawPrisma.joinRequest.create({
        data: {
          branchId: branch.id,
          fullName,
          email: normalizedEmail,
          phone,
          yearsExp: yearsExp ?? 0,
          message,
          userId: user.id,
          status: 'PENDING',
        },
      });

      const managers = await branchManagerIds(branch.id);
      await notifyMany(managers, {
        branchId: branch.id,
        type: 'JOIN_REQUEST',
        titleEn: 'New join request',
        titleAr: 'طلب انضمام جديد',
        bodyEn: `${fullName} applied to join ${branch.name}`,
        bodyAr: `${fullName} قدّم طلب انضمام لفرع ${branch.nameAr}`,
        link: '/join-requests',
      });

      return request;
    });

    res.status(201).json({
      success: true,
      requestId: result.id,
      message: 'Your application was submitted and is awaiting manager approval',
    });
  }),
);

// ------------------------------- GET /public/branches  (for the apply screen)
router.get(
  '/public/branches',
  asyncHandler(async (_req, res) => {
    const branches = await runUnscoped(() =>
      rawPrisma.branch.findMany({
        where: { isActive: true },
        select: { id: true, name: true, nameAr: true, city: true, code: true },
        orderBy: { name: 'asc' },
      }),
    );
    res.json({ branches });
  }),
);

export default router;
