import { Router } from 'express';
import { z } from 'zod';

import { rawPrisma, prisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { num } from '../../utils/helpers.js';

const router = Router();

const branchSchema = z.object({
  code: z.string().min(2).max(20).regex(/^[A-Za-z0-9_-]+$/, 'Code must be alphanumeric'),
  name: z.string().min(2).max(120),
  nameAr: z.string().min(2).max(120),
  address: z.string().max(255).optional(),
  addressAr: z.string().max(255).optional(),
  phone: z.string().max(30).optional(),
  city: z.string().max(80).optional(),
  timezone: z.string().max(60).optional(),
  currency: z.string().max(10).optional(),
  openingTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  closingTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

// ------------------------------------------------------- GET /  (list branches)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    // Non-owners only ever see the branches they belong to.
    const where = req.user.isSuperAdmin
      ? {}
      : { id: { in: req.user.allowedBranchIds ?? [] } };

    const branches = await rawPrisma.branch.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      include: {
        manager: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true } },
        _count: { select: { users: true, appointments: true, services: true } },
      },
    });

    res.json({ branches });
  }),
);

// ---------------------------------------------------------------- GET /:id
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!req.user.isSuperAdmin && !(req.user.allowedBranchIds ?? []).includes(req.params.id)) {
      throw forbidden('You do not have access to this branch');
    }

    const branch = await rawPrisma.branch.findUnique({
      where: { id: req.params.id },
      include: {
        manager: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true, email: true } },
        _count: { select: { users: true, services: true, customers: true, appointments: true } },
      },
    });
    if (!branch) throw notFound('Branch not found');

    res.json({ branch });
  }),
);

// -------------------------------------------------- POST /  (owner only)
router.post(
  '/',
  requirePermission(P.BRANCH_CREATE),
  validate(branchSchema),
  asyncHandler(async (req, res) => {
    const branch = await rawPrisma.branch.create({
      data: { ...req.body, code: req.body.code.toUpperCase() },
    });

    await recordAudit({
      req,
      action: 'branch.create',
      entityType: 'Branch',
      entityId: branch.id,
      branchId: branch.id,
      after: branch,
    });

    res.status(201).json({ branch });
  }),
);

// ------------------------------------------------------------ PATCH /:id
router.patch(
  '/:id',
  requirePermission(P.BRANCH_UPDATE),
  validate(branchSchema.partial()),
  asyncHandler(async (req, res) => {
    if (!req.user.isSuperAdmin && !(req.user.allowedBranchIds ?? []).includes(req.params.id)) {
      throw forbidden('You can only edit your own branch');
    }

    const before = await rawPrisma.branch.findUnique({ where: { id: req.params.id } });
    if (!before) throw notFound('Branch not found');

    const branch = await rawPrisma.branch.update({
      where: { id: req.params.id },
      data: { ...req.body, ...(req.body.code ? { code: req.body.code.toUpperCase() } : {}) },
    });

    await recordAudit({
      req,
      action: 'branch.update',
      entityType: 'Branch',
      entityId: branch.id,
      branchId: branch.id,
      before,
      after: branch,
    });

    res.json({ branch });
  }),
);

// ----------------------------------- PATCH /:id/manager  (assign responsible)
router.patch(
  '/:id/manager',
  requirePermission(P.STAFF_ASSIGN_MANAGER),
  requireConfirmation,
  validate(z.object({ managerId: z.string().uuid().nullable(), confirm: z.any().optional() })),
  asyncHandler(async (req, res) => {
    const branchId = req.params.id;
    if (!req.user.isSuperAdmin && !(req.user.allowedBranchIds ?? []).includes(branchId)) {
      throw forbidden('You can only manage your own branch');
    }

    const { managerId } = req.body;
    const before = await rawPrisma.branch.findUnique({
      where: { id: branchId },
      select: { managerId: true },
    });

    if (managerId) {
      const candidate = await rawPrisma.user.findFirst({
        where: {
          id: managerId,
          status: 'ACTIVE',
          OR: [{ primaryBranchId: branchId }, { memberships: { some: { branchId } } }],
        },
      });
      if (!candidate) throw notFound('That employee is not part of this branch');

      // Being "in charge" implies at least deputy-level authority.
      if (!['BRANCH_MANAGER', 'DEPUTY_MANAGER', 'SUPER_ADMIN'].includes(candidate.role)) {
        await rawPrisma.user.update({
          where: { id: managerId },
          data: { role: 'DEPUTY_MANAGER' },
        });
      }
      await rawPrisma.branchMember.upsert({
        where: { userId_branchId: { userId: managerId, branchId } },
        update: { role: 'BRANCH_MANAGER' },
        create: { userId: managerId, branchId, role: 'BRANCH_MANAGER' },
      });
    }

    const branch = await rawPrisma.branch.update({
      where: { id: branchId },
      data: { managerId },
      include: { manager: { select: { id: true, fullName: true, fullNameAr: true } } },
    });

    await recordAudit({
      req,
      action: 'branch.assign_manager',
      entityType: 'Branch',
      entityId: branchId,
      branchId,
      before,
      after: { managerId },
    });

    res.json({ branch });
  }),
);

// ------------------------------------ PATCH /:id/status (activate/deactivate)
router.patch(
  '/:id/status',
  requirePermission(P.BRANCH_DELETE),
  requireConfirmation,
  validate(z.object({ isActive: z.boolean(), confirm: z.any().optional() })),
  asyncHandler(async (req, res) => {
    const branch = await rawPrisma.branch.update({
      where: { id: req.params.id },
      data: { isActive: req.body.isActive },
    });

    await recordAudit({
      req,
      action: req.body.isActive ? 'branch.activate' : 'branch.deactivate',
      entityType: 'Branch',
      entityId: branch.id,
      branchId: branch.id,
      after: { isActive: branch.isActive },
    });

    res.json({ branch });
  }),
);

// ------------------------------------------------------------- DELETE /:id
router.delete(
  '/:id',
  requirePermission(P.BRANCH_DELETE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const branch = await rawPrisma.branch.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { invoices: true, appointments: true } } },
    });
    if (!branch) throw notFound('Branch not found');

    // Branches with financial history are archived, never destroyed.
    if (branch._count.invoices > 0) {
      const archived = await rawPrisma.branch.update({
        where: { id: branch.id },
        data: { isActive: false },
      });
      await recordAudit({
        req,
        action: 'branch.archive',
        entityType: 'Branch',
        entityId: branch.id,
        branchId: branch.id,
        before: branch,
      });
      return res.json({
        branch: archived,
        archived: true,
        message: 'Branch has invoices and was deactivated instead of deleted',
      });
    }

    await rawPrisma.branch.delete({ where: { id: branch.id } });
    await recordAudit({
      req,
      action: 'branch.delete',
      entityType: 'Branch',
      entityId: branch.id,
      before: branch,
    });

    res.json({ success: true, archived: false });
  }),
);

// -------------------------------- GET /:id/summary  (headline numbers)
router.get(
  '/:id/summary',
  asyncHandler(async (req, res) => {
    const branchId = req.params.id;
    if (!req.user.isSuperAdmin && !(req.user.allowedBranchIds ?? []).includes(branchId)) {
      throw forbidden('You do not have access to this branch');
    }

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [revenue, staffCount, pendingRequests, upcoming] = await Promise.all([
      prisma.invoice.aggregate({
        where: { branchId, status: 'PAID', paidAt: { gte: startOfMonth } },
        _sum: { total: true, commissionTotal: true },
        _count: true,
      }),
      rawPrisma.user.count({
        where: { status: 'ACTIVE', OR: [{ primaryBranchId: branchId }, { memberships: { some: { branchId } } }] },
      }),
      prisma.joinRequest.count({ where: { branchId, status: 'PENDING' } }),
      prisma.appointment.count({
        where: { branchId, startAt: { gte: new Date() }, status: { in: ['PENDING', 'CONFIRMED'] } },
      }),
    ]);

    res.json({
      summary: {
        monthRevenue: num(revenue._sum.total),
        monthCommission: num(revenue._sum.commissionTotal),
        monthInvoices: revenue._count,
        staffCount,
        pendingRequests,
        upcomingAppointments: upcoming,
      },
    });
  }),
);

export default router;
