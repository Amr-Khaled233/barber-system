import { Router } from 'express';
import { z } from 'zod';

import { prisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { parsePagination, paginated } from '../../utils/helpers.js';

const router = Router();

const customerSchema = z.object({
  fullName: z.string().min(2).max(120),
  phone: z.string().min(6).max(30),
  email: z.string().email().optional().or(z.literal('')),
  notes: z.string().max(500).optional(),
  branchId: z.string().uuid().optional(),
});

router.get(
  '/',
  requirePermission(P.CUSTOMER_VIEW),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req.query);
    const search = req.query.search;

    const where = search
      ? {
          OR: [
            { fullName: { contains: String(search), mode: 'insensitive' } },
            { phone: { contains: String(search) } },
            { email: { contains: String(search), mode: 'insensitive' } },
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      prisma.customer.findMany({
        where, skip, take,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { appointments: true, invoices: true } } },
      }),
      prisma.customer.count({ where }),
    ]);

    res.json(paginated(items, total, { page, pageSize }));
  }),
);

router.get(
  '/:id',
  requirePermission(P.CUSTOMER_VIEW),
  asyncHandler(async (req, res) => {
    const customer = await prisma.customer.findFirst({
      where: { id: req.params.id },
      include: {
        appointments: {
          take: 20,
          orderBy: { startAt: 'desc' },
          include: {
            barber: { select: { id: true, fullName: true, fullNameAr: true } },
            services: { include: { service: { select: { name: true, nameAr: true } } } },
          },
        },
        invoices: { take: 20, orderBy: { paidAt: 'desc' } },
      },
    });
    if (!customer) throw notFound('Customer not found in your branch');
    res.json({ customer });
  }),
);

router.post(
  '/',
  requirePermission(P.CUSTOMER_MANAGE),
  validate(customerSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId ?? req.branchScope.activeBranchId;
    if (!branchId || !req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('Select a branch you manage');
    }

    const { email, ...rest } = req.body;
    const customer = await prisma.customer.create({
      data: { ...rest, branchId, email: email || null },
    });

    await recordAudit({
      req, action: 'customer.create', entityType: 'Customer', entityId: customer.id, branchId, after: customer,
    });
    res.status(201).json({ customer });
  }),
);

router.patch(
  '/:id',
  requirePermission(P.CUSTOMER_MANAGE),
  validate(customerSchema.partial()),
  asyncHandler(async (req, res) => {
    const before = await prisma.customer.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Customer not found in your branch');

    const { branchId: _ignored, ...data } = req.body;
    const customer = await prisma.customer.update({ where: { id: before.id }, data });

    await recordAudit({
      req, action: 'customer.update', entityType: 'Customer', entityId: customer.id,
      branchId: before.branchId, before, after: customer,
    });
    res.json({ customer });
  }),
);

router.delete(
  '/:id',
  requirePermission(P.CUSTOMER_MANAGE),
  requireConfirmation,
  asyncHandler(async (req, res) => {
    const before = await prisma.customer.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Customer not found in your branch');

    await prisma.customer.delete({ where: { id: before.id } });
    await recordAudit({
      req, action: 'customer.delete', entityType: 'Customer', entityId: before.id,
      branchId: before.branchId, before,
    });
    res.json({ success: true });
  }),
);

export default router;
