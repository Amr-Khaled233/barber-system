import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';

import { rawPrisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden, badRequest, conflict } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { env } from '../../config/env.js';

const router = Router();

/**
 * Cashier accounts. Only the owner reaches any of this — cashiers cannot see
 * or create other accounts.
 */

const createSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(3).max(120),
  fullNameAr: z.string().max(120).optional(),
  phone: z.string().max(30).optional(),
  password: z.string().min(8).max(72).optional(),
  branchId: z.string().uuid(),
});

const shape = (u) => ({
  id: u.id,
  email: u.email,
  fullName: u.fullName,
  fullNameAr: u.fullNameAr,
  phone: u.phone,
  role: u.role,
  status: u.status,
  branchId: u.branchId,
  branch: u.branch,
  lastLoginAt: u.lastLoginAt,
  createdAt: u.createdAt,
});

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requirePermission(P.USER_VIEW),
  asyncHandler(async (req, res) => {
    const users = await rawPrisma.user.findMany({
      where: {
        role: 'CASHIER',
        status: { not: 'ARCHIVED' },
        ...(req.branchScope.activeBranchId
          ? { branchId: req.branchScope.activeBranchId }
          : { branchId: { in: req.branchScope.branchIds } }),
      },
      orderBy: [{ status: 'asc' }, { fullName: 'asc' }],
      include: { branch: { select: { id: true, name: true, nameAr: true } } },
    });

    res.json({ users: users.map(shape) });
  }),
);

// ------------------------------------------------------------------ POST /
router.post(
  '/',
  requirePermission(P.USER_MANAGE),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const { branchId, password, ...rest } = req.body;

    if (!req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('That branch is outside your scope');
    }

    const email = rest.email.toLowerCase();
    if (await rawPrisma.user.findUnique({ where: { email } })) {
      throw conflict('An account with this email already exists');
    }

    const plainPassword = password ?? env.seed.defaultPassword;

    const user = await rawPrisma.user.create({
      data: {
        ...rest,
        email,
        passwordHash: await bcrypt.hash(plainPassword, 10),
        role: 'CASHIER',
        status: 'ACTIVE',
        branchId,
      },
      include: { branch: { select: { id: true, name: true, nameAr: true } } },
    });

    await recordAudit({
      req,
      action: 'cashier.create',
      entityType: 'User',
      entityId: user.id,
      branchId,
      after: { email: user.email, branchId },
    });

    res.status(201).json({
      user: shape(user),
      // Shown once so the owner can hand it over; never stored in plaintext.
      temporaryPassword: password ? undefined : plainPassword,
    });
  }),
);

// ------------------------------------------------------------- PATCH /:id
router.patch(
  '/:id',
  requirePermission(P.USER_MANAGE),
  validate(
    z.object({
      fullName: z.string().min(3).max(120).optional(),
      fullNameAr: z.string().max(120).optional(),
      phone: z.string().max(30).optional(),
      branchId: z.string().uuid().optional(),
      status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const before = await rawPrisma.user.findFirst({
      where: { id: req.params.id, role: 'CASHIER', branchId: { in: req.branchScope.branchIds } },
    });
    if (!before) throw notFound('Cashier not found');

    if (req.body.branchId && !req.branchScope.branchIds.includes(req.body.branchId)) {
      throw forbidden('That branch is outside your scope');
    }

    const user = await rawPrisma.user.update({
      where: { id: before.id },
      data: req.body,
      include: { branch: { select: { id: true, name: true, nameAr: true } } },
    });

    // Suspension must take effect immediately, not at token expiry.
    if (req.body.status === 'SUSPENDED') {
      await rawPrisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await recordAudit({
      req,
      action: 'cashier.update',
      entityType: 'User',
      entityId: user.id,
      branchId: user.branchId,
      before: { status: before.status, branchId: before.branchId },
      after: req.body,
    });

    res.json({ user: shape(user) });
  }),
);

// Note: the owner cannot reset anyone's password. A cashier who forgets
// theirs uses the "forgot password" flow, which emails them a single-use
// link — so no one but the account holder ever sets that password.

// ------------------------------------------------------------ DELETE /:id
router.delete(
  '/:id',
  requirePermission(P.USER_MANAGE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const before = await rawPrisma.user.findFirst({
      where: { id: req.params.id, role: 'CASHIER', branchId: { in: req.branchScope.branchIds } },
      include: { _count: { select: { createdInvoices: true } } },
    });
    if (!before) throw notFound('Cashier not found');
    if (before.id === req.user.id) throw badRequest('You cannot delete your own account');

    // Whoever wrote invoices stays on record — archive instead of delete.
    if (before._count.createdInvoices > 0) {
      await rawPrisma.user.update({
        where: { id: before.id },
        data: { status: 'ARCHIVED' },
      });
      await rawPrisma.refreshToken.updateMany({
        where: { userId: before.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await recordAudit({
        req,
        action: 'cashier.archive',
        entityType: 'User',
        entityId: before.id,
        branchId: before.branchId,
      });
      return res.json({
        success: true,
        archived: true,
        message: 'Cashier has invoices and was archived instead of deleted',
      });
    }

    await rawPrisma.user.delete({ where: { id: before.id } });
    await recordAudit({
      req,
      action: 'cashier.delete',
      entityType: 'User',
      entityId: before.id,
      branchId: before.branchId,
      before: { email: before.email },
    });

    res.json({ success: true, archived: false });
  }),
);

export default router;
