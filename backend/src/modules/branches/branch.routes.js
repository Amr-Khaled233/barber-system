import { Router } from 'express';
import { z } from 'zod';

import { rawPrisma, prisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { num, dayjs } from '../../utils/helpers.js';

const router = Router();

const branchSchema = z.object({
  code: z.string().min(2).max(20).regex(/^[A-Za-z0-9_-]+$/, 'Code must be alphanumeric'),
  name: z.string().min(2).max(120),
  nameAr: z.string().min(2).max(120),
  address: z.string().max(255).optional(),
  addressAr: z.string().max(255).optional(),
  phone: z.string().max(30).optional(),
  city: z.string().max(80).optional(),
  currency: z.string().max(10).optional(),
  openingTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  closingTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

// ------------------------------------------------------- GET /  (list branches)
router.get(
  '/',
  requirePermission(P.BRANCH_VIEW),
  asyncHandler(async (req, res) => {
    // A cashier only ever sees the branch they belong to.
    const where = req.user.isOwner ? {} : { id: { in: req.user.allowedBranchIds ?? [] } };

    const branches = await rawPrisma.branch.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      include: {
        _count: { select: { barbers: true, services: true, invoices: true, users: true } },
      },
    });

    res.json({ branches });
  }),
);

// ---------------------------------------------------------------- GET /:id
router.get(
  '/:id',
  requirePermission(P.BRANCH_VIEW),
  asyncHandler(async (req, res) => {
    if (!req.user.isOwner && !(req.user.allowedBranchIds ?? []).includes(req.params.id)) {
      throw forbidden('You do not have access to this branch');
    }

    const branch = await rawPrisma.branch.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { barbers: true, services: true, invoices: true, users: true } } },
    });
    if (!branch) throw notFound('Branch not found');

    res.json({ branch });
  }),
);

// -------------------------------------------------- POST /  (owner only)
router.post(
  '/',
  requirePermission(P.BRANCH_MANAGE),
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
  requirePermission(P.BRANCH_MANAGE),
  validate(branchSchema.partial()),
  asyncHandler(async (req, res) => {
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

// ------------------------------------ PATCH /:id/status (activate/deactivate)
router.patch(
  '/:id/status',
  requirePermission(P.BRANCH_MANAGE),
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
  requirePermission(P.BRANCH_MANAGE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const branch = await rawPrisma.branch.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { invoices: true } } },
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
  requirePermission(P.REPORT_VIEW),
  asyncHandler(async (req, res) => {
    const branchId = req.params.id;
    if (!req.user.isOwner && !(req.user.allowedBranchIds ?? []).includes(branchId)) {
      throw forbidden('You do not have access to this branch');
    }

    const startOfMonth = dayjs().startOf('month').toDate();

    const [revenue, barberCount] = await Promise.all([
      prisma.invoice.aggregate({
        where: { branchId, status: 'PAID', paidAt: { gte: startOfMonth } },
        _sum: { total: true, commissionTotal: true },
        _count: true,
      }),
      rawPrisma.barber.count({ where: { branchId, isActive: true } }),
    ]);

    res.json({
      summary: {
        monthRevenue: num(revenue._sum.total),
        monthCommission: num(revenue._sum.commissionTotal),
        monthInvoices: revenue._count,
        barberCount,
      },
    });
  }),
);

export default router;
