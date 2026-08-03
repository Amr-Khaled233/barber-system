import { Router } from 'express';
import { z } from 'zod';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { requirePermission, requireConfirmation } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, badRequest, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { buildInvoiceLines } from '../../services/commission.service.js';
import { num, round2, dayjs, parsePagination, paginated } from '../../utils/helpers.js';

const router = Router();

const itemSchema = z.object({
  serviceId: z.string().uuid().optional(),
  // Defaults to the invoice's barber; set it to split a ticket between two.
  barberId: z.string().uuid().optional(),
  name: z.string().max(120).optional(),
  nameAr: z.string().max(120).optional(),
  unitPrice: z.coerce.number().min(0).optional(),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
});

const createSchema = z.object({
  barberId: z.string().uuid(),
  items: z.array(itemSchema).min(1),
  customerName: z.string().max(120).optional(),
  customerPhone: z.string().max(30).optional(),
  discount: z.coerce.number().min(0).default(0),
  paymentMethod: z.enum(['CASH', 'CARD', 'TRANSFER', 'WALLET']).default('CASH'),
  note: z.string().max(255).optional(),
  branchId: z.string().uuid().optional(),
});

/** Cashiers see the sale but not the commission split. */
function shape(invoice, { includeCommission = true } = {}) {
  const base = {
    ...invoice,
    subtotal: num(invoice.subtotal),
    discount: num(invoice.discount),
    total: num(invoice.total),
    commissionTotal: num(invoice.commissionTotal),
    shopTotal: num(invoice.shopTotal),
    items: invoice.items?.map((i) => ({
      ...i,
      unitPrice: num(i.unitPrice),
      lineTotal: num(i.lineTotal),
      commissionPercent: num(i.commissionPercent),
      commissionAmount: num(i.commissionAmount),
    })),
  };

  if (includeCommission) return base;

  delete base.commissionTotal;
  delete base.shopTotal;
  base.items = base.items?.map(({ commissionPercent, commissionAmount, ...rest }) => rest);
  return base;
}

/** Per-branch sequential invoice number: HELWAN-2026-0001 */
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
  requirePermission(P.INVOICE_VIEW),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req.query);
    const { from, to, barberId, status } = req.query;
    const canSeeCommission = req.user.permissions.includes(P.REPORT_COMMISSION);

    const where = {
      ...(status ? { status: String(status) } : {}),
      ...(barberId ? { barberId: String(barberId) } : {}),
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
        where,
        skip,
        take,
        orderBy: { paidAt: 'desc' },
        include: {
          barber: { select: { id: true, fullName: true, fullNameAr: true, color: true } },
          branch: { select: { id: true, name: true, nameAr: true, currency: true } },
          createdBy: { select: { id: true, fullName: true } },
          items: true,
        },
      }),
      prisma.invoice.count({ where }),
      prisma.invoice.aggregate({ where, _sum: { total: true, commissionTotal: true } }),
    ]);

    res.json({
      ...paginated(
        items.map((i) => shape(i, { includeCommission: canSeeCommission })),
        total,
        { page, pageSize },
      ),
      totals: {
        revenue: num(totals._sum.total),
        ...(canSeeCommission ? { commission: num(totals._sum.commissionTotal) } : {}),
      },
    });
  }),
);

// ---------------------------------------------------------------- GET /:id
router.get(
  '/:id',
  requirePermission(P.INVOICE_VIEW),
  asyncHandler(async (req, res) => {
    const invoice = await prisma.invoice.findFirst({
      where: { id: req.params.id },
      include: {
        barber: { select: { id: true, fullName: true, fullNameAr: true } },
        branch: {
          select: { id: true, name: true, nameAr: true, address: true, phone: true, currency: true },
        },
        createdBy: { select: { id: true, fullName: true } },
        items: {
          include: { barber: { select: { id: true, fullName: true, fullNameAr: true } } },
        },
      },
    });
    if (!invoice) throw notFound('Invoice not found');

    res.json({
      invoice: shape(invoice, {
        includeCommission: req.user.permissions.includes(P.REPORT_COMMISSION),
      }),
    });
  }),
);

// ------------------------------------------------------------------ POST /
router.post(
  '/',
  requirePermission(P.INVOICE_CREATE),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.body.branchId ?? req.branchScope.activeBranchId;
    if (!branchId || !req.branchScope.branchIds.includes(branchId)) {
      throw forbidden('Select a specific branch first');
    }

    const { barberId, items, discount, paymentMethod, customerName, customerPhone, note } = req.body;

    const barber = await rawPrisma.barber.findFirst({
      where: { id: barberId, branchId },
      select: { id: true, isActive: true },
    });
    if (!barber) throw badRequest('Barber is not part of this branch');
    if (!barber.isActive) throw badRequest('That barber is no longer active');

    const { lines, subtotal, commissionTotal } = await buildInvoiceLines({
      branchId,
      defaultBarberId: barberId,
      items,
    });

    const total = round2(subtotal - discount);
    if (total < 0) throw badRequest('Discount cannot exceed the subtotal');

    const invoice = await rawPrisma.invoice.create({
      data: {
        branchId,
        invoiceNumber: await nextInvoiceNumber(branchId),
        barberId,
        customerName: customerName || null,
        customerPhone: customerPhone || null,
        subtotal,
        discount,
        total,
        commissionTotal,
        shopTotal: round2(total - commissionTotal),
        paymentMethod,
        note: note || null,
        status: 'PAID',
        paidAt: new Date(),
        createdById: req.user.id,
        items: { create: lines },
      },
      include: {
        items: { include: { barber: { select: { id: true, fullName: true, fullNameAr: true } } } },
        barber: { select: { id: true, fullName: true, fullNameAr: true } },
        branch: { select: { id: true, name: true, nameAr: true, currency: true } },
      },
    });

    await recordAudit({
      req,
      action: 'invoice.create',
      entityType: 'Invoice',
      entityId: invoice.id,
      branchId,
      after: { invoiceNumber: invoice.invoiceNumber, total, barberId },
    });

    res.status(201).json({
      invoice: shape(invoice, {
        includeCommission: req.user.permissions.includes(P.REPORT_COMMISSION),
      }),
    });
  }),
);

// ---------------------------------------------------------- POST /:id/refund
router.post(
  '/:id/refund',
  requirePermission(P.INVOICE_REFUND),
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
      req,
      action: 'invoice.refund',
      entityType: 'Invoice',
      entityId: before.id,
      branchId: before.branchId,
      before: { status: before.status, total: num(before.total) },
      after: { status: 'REFUNDED', reason: req.body.reason },
    });

    res.json({ invoice: shape(invoice) });
  }),
);

export default router;
