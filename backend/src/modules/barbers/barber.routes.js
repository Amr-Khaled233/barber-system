import { Router } from 'express';
import { z } from 'zod';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { changeBarberRate } from '../../services/commission.service.js';
import { num } from '../../utils/helpers.js';

const router = Router();

const barberSchema = z.object({
  fullName: z.string().min(2).max(120),
  fullNameAr: z.string().max(120).optional(),
  phone: z.string().max(30).optional(),
  commissionPercent: z.coerce.number().min(0).max(100).default(40),
  note: z.string().max(255).optional(),
  branchId: z.string().uuid().optional(),
});

const shape = (b) => ({ ...b, commissionPercent: num(b.commissionPercent) });

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requirePermission(P.BARBER_VIEW),
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';

    const barbers = await prisma.barber.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
      include: { branch: { select: { id: true, name: true, nameAr: true, currency: true } } },
    });

    // A cashier only needs the roster; the rates are none of their business.
    const canSeeRates = req.user.permissions.includes(P.BARBER_MANAGE);

    res.json({
      barbers: barbers.map((b) => {
        const row = shape(b);
        if (!canSeeRates) delete row.commissionPercent;
        return row;
      }),
    });
  }),
);

// ------------------------------------------------------------------ POST /
router.post(
  '/',
  requirePermission(P.BARBER_MANAGE),
  validate(barberSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId ?? req.branchScope.activeBranchId;
    if (!branchId || !req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('Select a specific branch first');
    }

    const { commissionPercent, branchId: _ignored, ...rest } = req.body;

    const barber = await rawPrisma.barber.create({
      data: {
        ...rest,
        branchId,
        commissionPercent,
        rateHistory: {
          create: {
            percent: commissionPercent,
            changedByName: req.user.fullName,
            note: 'Initial rate',
          },
        },
      },
      include: { branch: { select: { id: true, name: true, nameAr: true } } },
    });

    await recordAudit({
      req,
      action: 'barber.create',
      entityType: 'Barber',
      entityId: barber.id,
      branchId,
      after: { fullName: barber.fullName, commissionPercent },
    });

    res.status(201).json({ barber: shape(barber) });
  }),
);

// ------------------------------------------------------------- PATCH /:id
/**
 * One edit endpoint for everything about a barber: details, commission rate,
 * and which branch they work at. The rate still goes through the history
 * table, and moving branches is handled explicitly because the tenant
 * extension deliberately refuses to let a normal update change `branchId`.
 */
router.patch(
  '/:id',
  requirePermission(P.BARBER_MANAGE),
  validate(barberSchema.partial().extend({ isActive: z.boolean().optional() })),
  asyncHandler(async (req, res) => {
    const before = await prisma.barber.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Barber not found in your branch');

    const { commissionPercent, branchId, ...data } = req.body;

    // --- moving branch
    if (branchId && branchId !== before.branchId) {
      // The owner picks a branch in the switcher, then edits a barber and
      // moves them elsewhere — so the target must be checked against every
      // branch they can reach, not the one currently in scope.
      const reachable = req.user.isOwner
        ? Boolean(await rawPrisma.branch.findUnique({ where: { id: branchId }, select: { id: true } }))
        : req.branchScope.branchIds.includes(branchId);
      if (!reachable) throw forbidden('That branch is outside your scope');
      await rawPrisma.barber.update({ where: { id: before.id }, data: { branchId } });
      await recordAudit({
        req,
        action: 'barber.move_branch',
        entityType: 'Barber',
        entityId: before.id,
        branchId,
        before: { branchId: before.branchId },
        after: { branchId },
      });
    }

    // --- ordinary fields
    if (Object.keys(data).length) {
      await rawPrisma.barber.update({ where: { id: before.id }, data });
    }

    // --- rate, recorded in history
    if (commissionPercent !== undefined && num(before.commissionPercent) !== commissionPercent) {
      const { previousPercent } = await changeBarberRate({
        barberId: before.id,
        percent: commissionPercent,
        changedByName: req.user.fullName,
        note: req.body.note,
      });
      await recordAudit({
        req,
        action: 'barber.set_rate',
        entityType: 'Barber',
        entityId: before.id,
        branchId: before.branchId,
        before: { commissionPercent: previousPercent },
        after: { commissionPercent },
      });
    }

    if (Object.keys(data).length || branchId) {
      await recordAudit({
        req,
        action: 'barber.update',
        entityType: 'Barber',
        entityId: before.id,
        branchId: before.branchId,
        before: { fullName: before.fullName, isActive: before.isActive },
        after: data,
      });
    }

    const updated = await rawPrisma.barber.findUnique({
      where: { id: before.id },
      include: { branch: { select: { id: true, name: true, nameAr: true } } },
    });

    res.json({ barber: shape(updated) });
  }),
);

// ------------------------------------------------------------ DELETE /:id
router.delete(
  '/:id',
  requirePermission(P.BARBER_MANAGE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const before = await prisma.barber.findFirst({
      where: { id: req.params.id },
      include: { _count: { select: { invoiceItems: true, invoices: true } } },
    });
    if (!before) throw notFound('Barber not found in your branch');

    // Anyone who appears on an invoice is deactivated, never deleted —
    // otherwise past payroll would lose its subject.
    if (before._count.invoiceItems > 0 || before._count.invoices > 0) {
      const barber = await prisma.barber.update({
        where: { id: before.id },
        data: { isActive: false },
      });
      await recordAudit({
        req,
        action: 'barber.deactivate',
        entityType: 'Barber',
        entityId: before.id,
        branchId: before.branchId,
        before: { isActive: true },
      });
      return res.json({
        success: true,
        archived: true,
        barber: shape(barber),
        message: 'Barber has invoices and was deactivated instead of deleted',
      });
    }

    await prisma.barber.delete({ where: { id: before.id } });
    await recordAudit({
      req,
      action: 'barber.delete',
      entityType: 'Barber',
      entityId: before.id,
      branchId: before.branchId,
      before: { fullName: before.fullName },
    });

    res.json({ success: true, archived: false });
  }),
);

export default router;
