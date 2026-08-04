import { Router } from 'express';
import { z } from 'zod';

import { rawPrisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden, badRequest } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';

const router = Router();

/**
 * Cashier accounts. The owner does not create them — people sign up through
 * `POST /auth/register`, which queues a PENDING account that cannot log in.
 * Everything here is the owner deciding who gets let in.
 */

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
  requestNote: u.requestNote,
  lastLoginAt: u.lastLoginAt,
  approvedAt: u.approvedAt,
  createdAt: u.createdAt,
});

function branchFilter(req) {
  return req.branchScope.activeBranchId
    ? { branchId: req.branchScope.activeBranchId }
    : { branchId: { in: req.branchScope.branchIds } };
}

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requirePermission(P.USER_VIEW),
  asyncHandler(async (req, res) => {
    const status = req.query.status ? String(req.query.status) : null;

    const users = await rawPrisma.user.findMany({
      where: {
        role: 'CASHIER',
        ...(status ? { status } : { status: { notIn: ['ARCHIVED', 'PENDING'] } }),
        ...branchFilter(req),
      },
      orderBy: [{ createdAt: 'desc' }],
      include: { branch: { select: { id: true, name: true, nameAr: true } } },
    });

    res.json({ users: users.map(shape) });
  }),
);

/** Badge count for the sidebar. */
router.get(
  '/pending/count',
  requirePermission(P.USER_VIEW),
  asyncHandler(async (req, res) => {
    const pending = await rawPrisma.user.count({
      where: { role: 'CASHIER', status: 'PENDING', ...branchFilter(req) },
    });
    res.json({ pending });
  }),
);

// -------------------------------------------------------- POST /:id/approve
router.post(
  '/:id/approve',
  requirePermission(P.USER_MANAGE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const target = await rawPrisma.user.findFirst({
      where: {
        id: req.params.id,
        role: 'CASHIER',
        status: 'PENDING',
        branchId: { in: req.branchScope.branchIds },
      },
    });
    if (!target) throw notFound('Request not found');

    const user = await rawPrisma.user.update({
      where: { id: target.id },
      data: { status: 'ACTIVE', approvedAt: new Date(), approvedBy: req.user.fullName },
      include: { branch: { select: { id: true, name: true, nameAr: true } } },
    });

    await recordAudit({
      req,
      action: 'cashier.approve',
      entityType: 'User',
      entityId: user.id,
      branchId: user.branchId,
      before: { status: 'PENDING' },
      after: { status: 'ACTIVE', email: user.email },
    });

    res.json({ user: shape(user) });
  }),
);

// --------------------------------------------------------- POST /:id/reject
router.post(
  '/:id/reject',
  requirePermission(P.USER_MANAGE),
  requireConfirmation,
  validate(z.object({ reason: z.string().max(255).optional(), confirm: z.any().optional() })),
  asyncHandler(async (req, res) => {
    const target = await rawPrisma.user.findFirst({
      where: {
        id: req.params.id,
        role: 'CASHIER',
        status: 'PENDING',
        branchId: { in: req.branchScope.branchIds },
      },
    });
    if (!target) throw notFound('Request not found');

    // A rejected request is deleted outright: it never had access, holds no
    // history, and keeping it would block that email from applying again.
    await rawPrisma.user.delete({ where: { id: target.id } });

    await recordAudit({
      req,
      action: 'cashier.reject',
      entityType: 'User',
      entityId: target.id,
      branchId: target.branchId,
      before: { email: target.email, status: 'PENDING' },
      after: { reason: req.body.reason },
    });

    res.json({ success: true });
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
    if (before.status === 'PENDING') {
      throw badRequest('Approve or reject this request first');
    }

    if (req.body.branchId && !req.branchScope.branchIds.includes(req.body.branchId)) {
      // The owner may move a cashier to any branch they can reach, not just
      // the one currently selected in the switcher.
      const reachable = req.user.isOwner
        ? Boolean(
            await rawPrisma.branch.findUnique({
              where: { id: req.body.branchId },
              select: { id: true },
            }),
          )
        : false;
      if (!reachable) throw forbidden('That branch is outside your scope');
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

// Note: nobody can set another person's password — a cashier who forgets
// theirs uses the "forgot password" flow, which emails a single-use link.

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
      await rawPrisma.user.update({ where: { id: before.id }, data: { status: 'ARCHIVED' } });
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
