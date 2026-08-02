import { Router } from 'express';
import { z } from 'zod';

import { prisma, rawPrisma } from '../../db/prisma.js';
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
    const { action, entityType, actorId, from, to } = req.query;

    const where = {
      ...(action ? { action: { contains: String(action) } } : {}),
      ...(entityType ? { entityType: String(entityType) } : {}),
      ...(actorId ? { actorId: String(actorId) } : {}),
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
        where, skip, take,
        orderBy: { createdAt: 'desc' },
        include: {
          actor: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true, role: true } },
          branch: { select: { id: true, name: true, nameAr: true } },
        },
      }),
      prisma.auditLog.count({ where }),
    ]);

    res.json(paginated(items, total, { page, pageSize }));
  }),
);

// ========================================================= NOTIFICATIONS

router.get(
  '/notifications',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req.query, 20);
    const where = {
      userId: req.user.id,
      ...(req.query.unreadOnly === 'true' ? { isRead: false } : {}),
    };

    const [items, total, unread] = await Promise.all([
      rawPrisma.notification.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      rawPrisma.notification.count({ where }),
      rawPrisma.notification.count({ where: { userId: req.user.id, isRead: false } }),
    ]);

    res.json({ ...paginated(items, total, { page, pageSize }), unread });
  }),
);

router.patch(
  '/notifications/:id/read',
  asyncHandler(async (req, res) => {
    // Scoped by userId — a notification is never readable by anyone else.
    const result = await rawPrisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user.id },
      data: { isRead: true },
    });
    if (!result.count) throw notFound('Notification not found');
    res.json({ success: true });
  }),
);

router.post(
  '/notifications/read-all',
  asyncHandler(async (req, res) => {
    await rawPrisma.notification.updateMany({
      where: { userId: req.user.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ success: true });
  }),
);

// =============================================================== REVIEWS

router.get(
  '/reviews',
  requirePermission(P.REVIEW_VIEW),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req.query);
    const canSeeAll = req.user.permissions.includes(P.REVIEW_MANAGE);

    const where = {
      ...(canSeeAll
        ? req.query.barberId
          ? { barberId: String(req.query.barberId) }
          : {}
        : { barberId: req.user.id }),
    };

    const [items, total, avg] = await Promise.all([
      prisma.review.findMany({
        where, skip, take,
        orderBy: { createdAt: 'desc' },
        include: {
          barber: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true } },
          customer: { select: { id: true, fullName: true } },
        },
      }),
      prisma.review.count({ where }),
      prisma.review.aggregate({ where, _avg: { rating: true } }),
    ]);

    res.json({
      ...paginated(items, total, { page, pageSize }),
      averageRating: avg._avg.rating ? Math.round(avg._avg.rating * 10) / 10 : 0,
    });
  }),
);

const reviewSchema = z.object({
  appointmentId: z.string().uuid().optional(),
  barberId: z.string().uuid(),
  customerId: z.string().uuid().optional(),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().max(500).optional(),
});

router.post(
  '/reviews',
  requirePermission(P.REVIEW_MANAGE),
  validate(reviewSchema),
  asyncHandler(async (req, res) => {
    const branchId = req.branchScope.activeBranchId;
    if (!branchId) throw forbidden('Select a specific branch first');

    const review = await prisma.review.create({ data: { ...req.body, branchId } });

    // Keep the cached rating on the barber profile in step.
    const agg = await prisma.review.aggregate({
      where: { barberId: req.body.barberId },
      _avg: { rating: true },
      _count: true,
    });
    await rawPrisma.barberProfile.updateMany({
      where: { userId: req.body.barberId },
      data: {
        ratingAvg: Math.round((agg._avg.rating ?? 0) * 10) / 10,
        ratingCount: agg._count,
      },
    });

    await recordAudit({
      req, action: 'review.create', entityType: 'Review', entityId: review.id, branchId, after: review,
    });

    res.status(201).json({ review });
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

    const where = from || to
      ? {
          spentAt: {
            ...(from ? { gte: dayjs(String(from)).startOf('day').toDate() } : {}),
            ...(to ? { lte: dayjs(String(to)).endOf('day').toDate() } : {}),
          },
        }
      : {};

    const [items, total, agg] = await Promise.all([
      prisma.expense.findMany({
        where, skip, take,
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
      req, action: 'expense.create', entityType: 'Expense', entityId: expense.id, branchId, after: expense,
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
      req, action: 'expense.delete', entityType: 'Expense', entityId: before.id,
      branchId: before.branchId, before,
    });

    res.json({ success: true });
  }),
);

export default router;
