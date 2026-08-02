import { Router } from 'express';
import { z } from 'zod';

import { prisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { num } from '../../utils/helpers.js';

const router = Router();

const serviceSchema = z.object({
  name: z.string().min(2).max(120),
  nameAr: z.string().min(2).max(120),
  description: z.string().max(500).optional(),
  price: z.coerce.number().min(0).max(1_000_000),
  durationMin: z.coerce.number().int().min(5).max(600).default(30),
  color: z.string().max(20).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  branchId: z.string().uuid().optional(),
});

const shape = (s) => ({ ...s, price: num(s.price) });

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requirePermission(P.SERVICE_VIEW),
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    const services = await prisma.service.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: {
        category: { select: { id: true, name: true, nameAr: true } },
        branch: { select: { id: true, name: true, nameAr: true, currency: true } },
      },
      orderBy: [{ categoryId: 'asc' }, { name: 'asc' }],
    });
    res.json({ services: services.map(shape) });
  }),
);

// -------------------------------------------------------- GET /categories
router.get(
  '/categories',
  requirePermission(P.SERVICE_VIEW),
  asyncHandler(async (_req, res) => {
    const categories = await prisma.serviceCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { services: true } } },
    });
    res.json({ categories });
  }),
);

router.post(
  '/categories',
  requirePermission(P.SERVICE_MANAGE),
  validate(z.object({ name: z.string().min(2).max(80), nameAr: z.string().min(2).max(80), sortOrder: z.coerce.number().int().optional() })),
  asyncHandler(async (req, res) => {
    const branchId = req.branchScope.activeBranchId;
    if (!branchId) throw forbidden('Select a specific branch first');
    const category = await prisma.serviceCategory.create({ data: { ...req.body, branchId } });
    await recordAudit({ req, action: 'service_category.create', entityType: 'ServiceCategory', entityId: category.id, branchId, after: category });
    res.status(201).json({ category });
  }),
);

// ------------------------------------------------------------------ POST /
router.post(
  '/',
  requirePermission(P.SERVICE_MANAGE),
  validate(serviceSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId ?? req.branchScope.activeBranchId;
    if (!branchId || !req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('Select a branch you manage');
    }

    const service = await prisma.service.create({ data: { ...req.body, branchId } });
    await recordAudit({
      req, action: 'service.create', entityType: 'Service', entityId: service.id, branchId, after: service,
    });
    res.status(201).json({ service: shape(service) });
  }),
);

// ------------------------------------------------------------- PATCH /:id
router.patch(
  '/:id',
  requirePermission(P.SERVICE_MANAGE),
  validate(serviceSchema.partial().extend({ isActive: z.boolean().optional() })),
  asyncHandler(async (req, res) => {
    const before = await prisma.service.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Service not found in your branch');

    const { branchId: _ignored, ...data } = req.body;
    const service = await prisma.service.update({ where: { id: before.id }, data });

    await recordAudit({
      req, action: 'service.update', entityType: 'Service', entityId: service.id,
      branchId: before.branchId, before: shape(before), after: shape(service),
    });
    res.json({ service: shape(service) });
  }),
);

// ------------------------------------------------------------ DELETE /:id
router.delete(
  '/:id',
  requirePermission(P.SERVICE_MANAGE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const before = await prisma.service.findFirst({
      where: { id: req.params.id },
      include: { _count: { select: { invoiceItems: true, appointments: true } } },
    });
    if (!before) throw notFound('Service not found in your branch');

    // Keep historical invoices intact — deactivate instead of deleting.
    if (before._count.invoiceItems > 0 || before._count.appointments > 0) {
      const service = await prisma.service.update({
        where: { id: before.id },
        data: { isActive: false },
      });
      await recordAudit({
        req, action: 'service.deactivate', entityType: 'Service', entityId: before.id,
        branchId: before.branchId, before: shape(before),
      });
      return res.json({
        success: true, archived: true, service: shape(service),
        message: 'Service is in use and was deactivated instead of deleted',
      });
    }

    await prisma.service.delete({ where: { id: before.id } });
    await recordAudit({
      req, action: 'service.delete', entityType: 'Service', entityId: before.id,
      branchId: before.branchId, before: shape(before),
    });
    res.json({ success: true, archived: false });
  }),
);

export default router;
