import { Router } from 'express';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { runUnscoped } from '../../db/context.js';
import { asyncHandler } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { num, round2, dayjs } from '../../utils/helpers.js';
import {
  revenueSummary,
  revenueTimeSeries,
  barberCommissions,
  branchComparison,
} from '../reports/report.service.js';

const router = Router();

/**
 * One endpoint, two shapes. A cashier gets their own till for today; the owner
 * gets the money. The frontend never has to ask for data it can't render.
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const branchIds = req.branchScope.branchIds;
    const monthStart = dayjs().startOf('month').toDate();
    const now = new Date();
    const todayStart = dayjs().startOf('day').toDate();
    const todayEnd = dayjs().endOf('day').toDate();

    // ---------------------------------------------------------- CASHIER view
    if (!req.user.permissions.includes(P.REPORT_VIEW)) {
      const [today, mine, recent, barberCount] = await Promise.all([
        rawPrisma.invoice.aggregate({
          where: {
            branchId: { in: branchIds },
            status: 'PAID',
            paidAt: { gte: todayStart, lte: todayEnd },
          },
          _sum: { total: true },
          _count: true,
        }),
        rawPrisma.invoice.aggregate({
          where: {
            branchId: { in: branchIds },
            status: 'PAID',
            createdById: req.user.id,
            paidAt: { gte: todayStart, lte: todayEnd },
          },
          _sum: { total: true },
          _count: true,
        }),
        prisma.invoice.findMany({
          where: { paidAt: { gte: todayStart, lte: todayEnd } },
          take: 10,
          orderBy: { paidAt: 'desc' },
          include: { barber: { select: { id: true, fullName: true, fullNameAr: true, color: true } } },
        }),
        prisma.barber.count({ where: { isActive: true } }),
      ]);

      return res.json({
        role: 'CASHIER',
        stats: {
          todayRevenue: num(today._sum.total),
          todayInvoices: today._count,
          myRevenue: num(mine._sum.total),
          myInvoices: mine._count,
          activeBarbers: barberCount,
        },
        recentInvoices: recent.map((i) => ({
          id: i.id,
          invoiceNumber: i.invoiceNumber,
          total: num(i.total),
          paidAt: i.paidAt,
          customerName: i.customerName,
          barber: i.barber,
        })),
      });
    }

    // ------------------------------------------------------------ OWNER view
    const [summary, series, barbers] = await Promise.all([
      revenueSummary({ branchIds, start: monthStart, end: now }),
      revenueTimeSeries({ branchIds, start: monthStart, end: now, granularity: 'day' }),
      barberCommissions({ branchIds, start: monthStart, end: now }),
    ]);

    const [todayAgg, activeBarbers, branchCount] = await Promise.all([
      rawPrisma.invoice.aggregate({
        where: {
          branchId: { in: branchIds },
          status: 'PAID',
          paidAt: { gte: todayStart, lte: todayEnd },
        },
        _sum: { total: true },
        _count: true,
      }),
      rawPrisma.barber.count({ where: { branchId: { in: branchIds }, isActive: true } }),
      rawPrisma.branch.count({ where: { isActive: true } }),
    ]);

    const branches = req.branchScope.isAllBranches
      ? await runUnscoped(() => branchComparison({ start: monthStart, end: now }))
      : [];

    res.json({
      role: 'OWNER',
      stats: {
        ...summary,
        todayRevenue: num(todayAgg._sum.total),
        todayInvoices: todayAgg._count,
        activeBarbers,
        activeBranches: branchCount,
        topBarber: barbers[0]?.fullName ?? null,
      },
      series,
      barbers: barbers.slice(0, 8),
      branches,
    });
  }),
);

/** Small ticker used by the topbar. */
router.get(
  '/quick-stats',
  asyncHandler(async (req, res) => {
    const todayStart = dayjs().startOf('day').toDate();
    const todayEnd = dayjs().endOf('day').toDate();

    const agg = await rawPrisma.invoice.aggregate({
      where: {
        branchId: { in: req.branchScope.branchIds },
        status: 'PAID',
        paidAt: { gte: todayStart, lte: todayEnd },
      },
      _sum: { total: true },
      _count: true,
    });

    res.json({
      todayRevenue: round2(num(agg._sum.total)),
      todayInvoices: agg._count,
    });
  }),
);

export default router;
