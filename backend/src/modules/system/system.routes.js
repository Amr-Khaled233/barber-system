import { Router } from 'express';
import { z } from 'zod';

import { prisma } from '../../db/prisma.js';
import { requirePermission } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, notFound, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { recordAudit } from '../../services/audit.service.js';
import { parsePagination, paginated, num, dayjs } from '../../utils/helpers.js';

const router = Router();

// ============================================================ AUDIT LOG

router.get(
  '/audit',
  requirePermission(P.AUDIT_VIEW),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req.query, 30);
    const { action, entityType, from, to } = req.query;

    const where = {
      ...(action ? { action: { contains: String(action) } } : {}),
      ...(entityType ? { entityType: String(entityType) } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: dayjs(String(from)).startOf('day').toDate() } : {}),
              ...(to ? { lte: dayjs(String(to)).endOf('day').toDate() } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          actor: { select: { id: true, fullName: true, fullNameAr: true, role: true } },
          branch: { select: { id: true, name: true, nameAr: true } },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    res.json(paginated(items, total, { page, pageSize }));
  }),
);

// ============================================================== EXPENSES

const expenseSchema = z.object({
  title: z.string().min(2).max(120),
  category: z.string().max(60).default('GENERAL'),
  amount: z.coerce.number().min(0),
  note: z.string().max(255).optional(),
  spentAt: z.coerce.date().optional(),
});

router.get(
  '/expenses',
  requirePermission(P.EXPENSE_MANAGE),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req.query);
    const { from, to } = req.query;

    const where =
      from || to
        ? {
            spentAt: {
              ...(from ? { gte: dayjs(String(from)).startOf('day').toDate() } : {}),
              ...(to ? { lte: dayjs(String(to)).endOf('day').toDate() } : {}),
            },
          }
        : {};

    const [items, total, agg] = await Promise.all([
      prisma.expense.findMany({
        where,
        skip,
        take,
        orderBy: { spentAt: 'desc' },
        include: { createdBy: { select: { id: true, fullName: true } } },
      }),
      prisma.expense.count({ where }),
      prisma.expense.aggregate({ where, _sum: { amount: true } }),
    ]);

    res.json({
      ...paginated(items.map((e) => ({ ...e, amount: num(e.amount) })), total, { page, pageSize }),
      totalAmount: num(agg._sum.amount),
    });
  }),
);

router.post(
  '/expenses',
  requirePermission(P.EXPENSE_MANAGE),
  validate(expenseSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.branchScope.activeBranchId;
    if (!branchId) throw forbidden('Select a specific branch first');

    const expense = await prisma.expense.create({
      data: { ...req.body, branchId, createdById: req.user.id },
    });

    await recordAudit({
      req,
      action: 'expense.create',
      entityType: 'Expense',
      entityId: expense.id,
      branchId,
      after: expense,
    });

    res.status(201).json({ expense: { ...expense, amount: num(expense.amount) } });
  }),
);

router.delete(
  '/expenses/:id',
  requirePermission(P.EXPENSE_MANAGE),
  asyncHandler(async (req, res) => {
    const before = await prisma.expense.findFirst({ where: { id: req.params.id } });
    if (!before) throw notFound('Expense not found in your branch');

    await prisma.expense.delete({ where: { id: before.id } });
    await recordAudit({
      req,
      action: 'expense.delete',
      entityType: 'Expense',
      entityId: before.id,
      branchId: before.branchId,
      before,
    });

    res.json({ success: true });
  }),
);

export default router;
