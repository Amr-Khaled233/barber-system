import { Router } from 'express';

import { prisma, rawPrisma } from '../../db/prisma.js';
import { runUnscoped } from '../../db/context.js';
import { asyncHandler } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { num, round2, dayjs, dateOnly } from '../../utils/helpers.js';
import { revenueSummary, revenueTimeSeries, barberPerformance, branchComparison, myEarnings } from '../reports/report.service.js';

const router = Router();

/**
 * One endpoint, three shapes — the dashboard payload is built for the caller's
 * role so the frontend never has to fetch data it isn't allowed to render.
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const branchIds = req.branchScope.branchIds;
    const monthStart = dayjs().startOf('month').toDate();
    const now = new Date();
    const todayStart = dayjs().startOf('day').toDate();
    const todayEnd = dayjs().endOf('day').toDate();

    // ---------------------------------------------------------- BARBER view
    if (req.user.role === 'BARBER') {
      const [earnings, todayAppointments, attendance, nextUp] = await Promise.all([
        myEarnings({ branchIds, barberId: req.user.id, start: monthStart, end: now }),
        prisma.appointment.count({
          where: { barberId: req.user.id, startAt: { gte: todayStart, lte: todayEnd } },
        }),
        prisma.attendance.findFirst({ where: { userId: req.user.id, workDate: dateOnly() } }),
        prisma.appointment.findMany({
          where: {
            barberId: req.user.id,
            startAt: { gte: now },
            status: { in: ['PENDING', 'CONFIRMED'] },
          },
          take: 5,
          orderBy: { startAt: 'asc' },
          include: {
            customer: { select: { fullName: true, phone: true } },
            services: { include: { service: { select: { name: true, nameAr: true } } } },
          },
        }),
      ]);

      return res.json({
        role: 'BARBER',
        stats: {
          monthEarnings: earnings.earnings,
          monthRevenue: earnings.revenue,
          commissionPercent: earnings.currentCommission,
          todayAppointments,
          rating: earnings.rating,
          reviewCount: earnings.reviewCount,
          servicesSold: earnings.servicesSold,
        },
        series: earnings.series,
        attendanceToday: attendance,
        upcoming: nextUp,
      });
    }

    // ----------------------------------------------------- SUPER ADMIN view
    if (req.user.isSuperAdmin && req.branchScope.isAllBranches) {
      const [branches, summary, series] = await Promise.all([
        runUnscoped(() => branchComparison({ start: monthStart, end: now })),
        revenueSummary({ branchIds, start: monthStart, end: now }),
        revenueTimeSeries({ branchIds, start: monthStart, end: now, granularity: 'day' }),
      ]);

      const [totalStaff, activeBranches, pendingRequests] = await Promise.all([
        rawPrisma.user.count({ where: { status: 'ACTIVE', role: { not: 'SUPER_ADMIN' } } }),
        rawPrisma.branch.count({ where: { isActive: true } }),
        rawPrisma.joinRequest.count({ where: { status: 'PENDING' } }),
      ]);

      return res.json({
        role: 'SUPER_ADMIN',
        stats: {
          ...summary,
          totalStaff,
          activeBranches,
          pendingRequests,
          bestBranch: branches[0]?.name ?? null,
        },
        series,
        branches,
      });
    }

    // --------------------------------------------- MANAGER / RECEPTIONIST view
    const canSeeReports = req.user.permissions.includes(P.REPORT_VIEW);

    const [summary, series, barbers, pendingRequests, todayAppointments, upcoming] = await Promise.all([
      canSeeReports ? revenueSummary({ branchIds, start: monthStart, end: now }) : null,
      canSeeReports ? revenueTimeSeries({ branchIds, start: monthStart, end: now, granularity: 'day' }) : [],
      canSeeReports ? barberPerformance({ branchIds, start: monthStart, end: now }) : [],
      req.user.permissions.includes(P.JOIN_VIEW)
        ? prisma.joinRequest.count({ where: { status: 'PENDING' } })
        : 0,
      prisma.appointment.count({ where: { startAt: { gte: todayStart, lte: todayEnd } } }),
      prisma.appointment.findMany({
        where: { startAt: { gte: now }, status: { in: ['PENDING', 'CONFIRMED'] } },
        take: 8,
        orderBy: { startAt: 'asc' },
        include: {
          customer: { select: { fullName: true, phone: true } },
          barber: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true } },
          services: { include: { service: { select: { name: true, nameAr: true } } } },
        },
      }),
    ]);

    const [staffCount, todayRevenue] = await Promise.all([
      rawPrisma.user.count({
        where: {
          status: 'ACTIVE',
          role: { not: 'SUPER_ADMIN' },
          OR: [
            { primaryBranchId: { in: branchIds } },
            { memberships: { some: { branchId: { in: branchIds } } } },
          ],
        },
      }),
      rawPrisma.invoice.aggregate({
        where: { branchId: { in: branchIds }, status: 'PAID', paidAt: { gte: todayStart, lte: todayEnd } },
        _sum: { total: true },
        _count: true,
      }),
    ]);

    res.json({
      role: req.user.role,
      stats: {
        ...(summary ?? {}),
        staffCount,
        pendingRequests,
        todayAppointments,
        todayRevenue: num(todayRevenue._sum.total),
        todayInvoices: todayRevenue._count,
      },
      series,
      barbers: barbers.slice(0, 6),
      upcoming,
    });
  }),
);

/** Small ticker used by the topbar. */
router.get(
  '/quick-stats',
  asyncHandler(async (req, res) => {
    const todayStart = dayjs().startOf('day').toDate();
    const todayEnd = dayjs().endOf('day').toDate();

    const [appointments, revenue, unread] = await Promise.all([
      prisma.appointment.count({ where: { startAt: { gte: todayStart, lte: todayEnd } } }),
      rawPrisma.invoice.aggregate({
        where: {
          branchId: { in: req.branchScope.branchIds },
          status: 'PAID',
          paidAt: { gte: todayStart, lte: todayEnd },
        },
        _sum: { total: true },
      }),
      rawPrisma.notification.count({ where: { userId: req.user.id, isRead: false } }),
    ]);

    res.json({
      todayAppointments: appointments,
      todayRevenue: round2(num(revenue._sum.total)),
      unreadNotifications: unread,
    });
  }),
);

export default router;
