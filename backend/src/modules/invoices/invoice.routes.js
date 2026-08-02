import { Router } from 'express';
import { z } from 'zod';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { requireAnyPermission, requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, badRequest, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { buildInvoiceLines } from '../../services/commission.service.js';
import { num, round2, dayjs, parsePagination, paginated } from '../../utils/helpers.js';

const router = Router();

const itemSchema = z.object({
  serviceId: z.string().uuid().optional(),
  barberId: z.string().uuid().optional(),
  name: z.string().max(120).optional(),
  nameAr: z.string().max(120).optional(),
  unitPrice: z.coerce.number().min(0).optional(),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
});

const createSchema = z.object({
  appointmentId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  barberId: z.string().uuid(),
  items: z.array(itemSchema).min(1),
  discount: z.coerce.number().min(0).default(0),
  tax: z.coerce.number().min(0).default(0),
  paymentMethod: z.enum(['CASH', 'CARD', 'TRANSFER', 'WALLET']).default('CASH'),
  branchId: z.string().uuid().optional(),
});

function ownershipFilter(req) {
  return req.user.permissions.includes(P.INVOICE_VIEW) ? {} : { barberId: req.user.id };
}

const shape = (inv) => ({
  ...inv,
  subtotal: num(inv.subtotal),
  discount: num(inv.discount),
  tax: num(inv.tax),
  total: num(inv.total),
  commissionTotal: num(inv.commissionTotal),
  shopTotal: num(inv.shopTotal),
  items: inv.items?.map((i) => ({
    ...i,
    unitPrice: num(i.unitPrice),
    lineTotal: num(i.lineTotal),
    commissionPercent: num(i.commissionPercent),
    commissionAmount: num(i.commissionAmount),
  })),
});

/** Per-branch sequential invoice number: BR-2026-0001 */
async function nextInvoiceNumber(branchId) {
  const branch = await rawPrisma.branch.findUnique({
    where: { id: branchId },
    select: { code: true },
  });
  const year = dayjs().year();
  const prefix = `${branch?.code ?? 'INV'}-${year}-`;

  const last = await rawPrisma.invoice.findFirst({
    where: { branchId, invoiceNumber: { startsWith: prefix } },
    orderBy: { invoiceNumber: 'desc' },
    select: { invoiceNumber: true },
  });

  const seq = last ? Number(last.invoiceNumber.split('-').pop()) + 1 : 1;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

// ------------------------------------------------------------------- GET /
router.get(
  '/',
  requireAnyPermission(P.INVOICE_VIEW, P.INVOICE_VIEW_OWN),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req.query);
    const { from, to, barberId, status } = req.query;

    const where = {
      ...ownershipFilter(req),
      ...(status ? { status: String(status) } : {}),
      ...(barberId && req.user.permissions.includes(P.INVOICE_VIEW) ? { barberId: String(barberId) } : {}),
      ...(from || to
        ? {
            paidAt: {
              ...(from ? { gte: dayjs(String(from)).startOf('day').toDate() } : {}),
              ...(to ? { lte: dayjs(String(to)).endOf('day').toDate() } : {}),
            },
          }
        : {}),
    };

    const [items, total, totals] = await Promise.all([
      prisma.invoice.findMany({
        where, skip, take,
        orderBy: { paidAt: 'desc' },
        include: {
          customer: { select: { id: true, fullName: true, phone: true } },
          barber: { select: { id: true, fullName: true, fullNameAr: true } },
          branch: { select: { id: true, name: true, nameAr: true, currency: true } },
          items: true,
        },
      }),
      prisma.invoice.count({ where }),
      prisma.invoice.aggregate({ where, _sum: { total: true, commissionTotal: true } }),
    ]);

    res.json({
      ...paginated(items.map(shape), total, { page, pageSize }),
      totals: {
        revenue: num(totals._sum.total),
        commission: num(totals._sum.commissionTotal),
      },
    });
  }),
);

// ---------------------------------------------------------------- GET /:id
router.get(
  '/:id',
  requireAnyPermission(P.INVOICE_VIEW, P.INVOICE_VIEW_OWN),
  asyncHandler(async (req, res) => {
    const invoice = await prisma.invoice.findFirst({
      where: { id: req.params.id, ...ownershipFilter(req) },
      include: {
        customer: true,
        barber: { select: { id: true, fullName: true, fullNameAr: true } },
        branch: { select: { id: true, name: true, nameAr: true, address: true, phone: true, currency: true } },
        items: { include: { barber: { select: { id: true, fullName: true, fullNameAr: true } } } },
      },
    });
    if (!invoice) throw notFound('Invoice not found');
    res.json({ invoice: shape(invoice) });
  }),
);

// ------------------------------------------------------------------ POST /
router.post(
  '/',
  requirePermission(P.INVOICE_MANAGE),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId ?? req.branchScope.activeBranchId;
    if (!branchId || !req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('Select a branch you manage');
    }

    const { appointmentId, customerId, barberId, items, discount, tax, paymentMethod } = req.body;

    const barber = await rawPrisma.user.findFirst({
      where: {
        id: barberId,
        OR: [{ primaryBranchId: branchId }, { memberships: { some: { branchId } } }],
      },
      select: { id: true },
    });
    if (!barber) throw badRequest('Barber is not part of this branch');

    if (appointmentId) {
      const appt = await rawPrisma.appointment.findFirst({ where: { id: appointmentId, branchId } });
      if (!appt) throw badRequest('Appointment does not belong to this branch');
      const already = await rawPrisma.invoice.findUnique({ where: { appointmentId } });
      if (already) throw badRequest('This appointment already has an invoice');
    }

    const { lines, subtotal, commissionTotal } = await buildInvoiceLines({
      branchId, barberId, items,
    });

    const total = round2(subtotal - discount + tax);
    if (total < 0) throw badRequest('Discount cannot exceed the subtotal');
    const shopTotal = round2(total - commissionTotal);

    const invoice = await rawPrisma.invoice.create({
      data: {
        branchId,
        invoiceNumber: await nextInvoiceNumber(branchId),
        appointmentId: appointmentId ?? null,
        customerId: customerId ?? null,
        barberId,
        subtotal,
        discount,
        tax,
        total,
        commissionTotal,
        shopTotal,
        paymentMethod,
        status: 'PAID',
        paidAt: new Date(),
        createdById: req.user.id,
        items: { create: lines },
      },
      include: {
        items: true,
        customer: { select: { id: true, fullName: true, phone: true } },
        barber: { select: { id: true, fullName: true, fullNameAr: true } },
        branch: { select: { id: true, name: true, nameAr: true, currency: true } },
      },
    });

    // Closing the sale closes the appointment.
    if (appointmentId) {
      await rawPrisma.appointment.update({
        where: { id: appointmentId },
        data: { status: 'COMPLETED' },
      });
    }

    await recordAudit({
      req, action: 'invoice.create', entityType: 'Invoice', entityId: invoice.id, branchId,
      after: { invoiceNumber: invoice.invoiceNumber, total, commissionTotal, barberId },
    });

    res.status(201).json({ invoice: shape(invoice) });
  }),
);

// ---------------------------------------------------------- POST /:id/refund
router.post(
  '/:id/refund',
  requirePermission(P.INVOICE_MANAGE),
  requireConfirmation,
  validate(z.object({ reason: z.string().max(255).optional(), confirm: z.any().optional() })),
  asyncHandler(async (req, res) => {
    const before = await prisma.invoice.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Invoice not found in your branch');
    if (before.status !== 'PAID') throw badRequest('Only paid invoices can be refunded');

    const invoice = await prisma.invoice.update({
      where: { id: before.id },
      data: { status: 'REFUNDED' },
      include: { items: true },
    });

    await recordAudit({
      req, action: 'invoice.refund', entityType: 'Invoice', entityId: before.id,
      branchId: before.branchId,
      before: { status: before.status, total: num(before.total) },
      after: { status: 'REFUNDED', reason: req.body.reason },
    });

    res.json({ invoice: shape(invoice) });
  }),
);

export default router;
