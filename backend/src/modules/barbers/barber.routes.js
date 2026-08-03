import { Router } from 'express';
import { z } from 'zod';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden, badRequest } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { changeBarberRate } from '../../services/commission.service.js';
import { num, round2, resolveDateRange } from '../../utils/helpers.js';

const router = Router();

const barberSchema = z.object({
  fullName: z.string().min(2).max(120),
  fullNameAr: z.string().max(120).optional(),
  phone: z.string().max(30).optional(),
  color: z.string().max(20).optional(),
  commissionPercent: z.coerce.number().min(0).max(100).default(40),
  note: z.string().max(255).optional(),
  branchId: z.string().uuid().optional(),
});

const shape = (b) => ({
  ...b,
  commissionPercent: num(b.commissionPercent),
});

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requirePermission(P.BARBER_VIEW),
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';

    const barbers = await prisma.barber.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
      include: {
        branch: { select: { id: true, name: true, nameAr: true, currency: true } },
        _count: { select: { invoiceItems: true } },
      },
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

// ---------------------------------------------------------------- GET /:id
router.get(
  '/:id',
  requirePermission(P.BARBER_MANAGE),
  asyncHandler(async (req, res) => {
    const barber = await prisma.barber.findFirst({
      where: { id: req.params.id },
      include: {
        branch: { select: { id: true, name: true, nameAr: true, currency: true } },
        rateHistory: { orderBy: { effectiveFrom: 'desc' } },
      },
    });
    if (!barber) throw notFound('Barber not found in your branch');

    const { start, end } = resolveDateRange({
      from: req.query.from,
      to: req.query.to,
      preset: req.query.preset ?? 'month',
    });

    const items = await rawPrisma.invoiceItem.findMany({
      where: {
        barberId: barber.id,
        invoice: { status: 'PAID', paidAt: { gte: start, lte: end } },
      },
      select: { lineTotal: true, commissionAmount: true, quantity: true },
    });

    res.json({
      barber: {
        ...shape(barber),
        rateHistory: barber.rateHistory.map((r) => ({
          id: r.id,
          percent: num(r.percent),
          effectiveFrom: r.effectiveFrom,
          effectiveTo: r.effectiveTo,
          isActive: r.effectiveTo === null,
          note: r.note,
          changedByName: r.changedByName,
        })),
      },
      period: {
        start,
        end,
        jobs: items.reduce((sum, i) => sum + i.quantity, 0),
        revenue: round2(items.reduce((sum, i) => sum + num(i.lineTotal), 0)),
        earnings: round2(items.reduce((sum, i) => sum + num(i.commissionAmount), 0)),
      },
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
router.patch(
  '/:id',
  requirePermission(P.BARBER_MANAGE),
  validate(barberSchema.partial().extend({ isActive: z.boolean().optional() })),
  asyncHandler(async (req, res) => {
    const before = await prisma.barber.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Barber not found in your branch');

    // The rate has its own endpoint so every change is recorded in history.
    const { commissionPercent: _rate, branchId: _branch, ...data } = req.body;

    const barber = await prisma.barber.update({ where: { id: before.id }, data });

    await recordAudit({
      req,
      action: 'barber.update',
      entityType: 'Barber',
      entityId: barber.id,
      branchId: before.branchId,
      before: { fullName: before.fullName, isActive: before.isActive },
      after: data,
    });

    res.json({ barber: shape(barber) });
  }),
);

// -------------------------------------------------- PUT /:id/commission
router.put(
  '/:id/commission',
  requirePermission(P.BARBER_SET_RATE),
  requireConfirmation,
  validate(
    z.object({
      percent: z.coerce.number().min(0).max(100),
      note: z.string().max(255).optional(),
      confirm: z.any().optional(),
    }),
  ),
  asyncHandler(async (req, res) => {
    const barber = await prisma.barber.findFirst({ where: { id: req.params.id } });
    if (!barber) throw notFound('Barber not found in your branch');

    const { previousPercent, newPercent } = await changeBarberRate({
      barberId: barber.id,
      percent: req.body.percent,
      changedByName: req.user.fullName,
      note: req.body.note,
    });

    await recordAudit({
      req,
      action: 'barber.set_rate',
      entityType: 'Barber',
      entityId: barber.id,
      branchId: barber.branchId,
      before: { commissionPercent: previousPercent },
      after: { commissionPercent: newPercent, note: req.body.note },
    });

    res.json({ success: true, previousPercent, newPercent });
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
