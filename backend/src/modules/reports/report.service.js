import { prisma, rawPrisma } from '../../db/prisma.js';
import { num, round2, dayjs, groupBy } from '../../utils/helpers.js';

/** Revenue, commission and shop-share totals for a window. */
export async function revenueSummary({ branchIds, start, end, barberId }) {
  const where = {
    branchId: { in: branchIds },
    status: 'PAID',
    paidAt: { gte: start, lte: end },
    ...(barberId ? { barberId } : {}),
  };

  const [agg, invoiceCount, customerCount, expenses] = await Promise.all([
    rawPrisma.invoice.aggregate({
      where,
      _sum: { total: true, commissionTotal: true, shopTotal: true, discount: true },
      _avg: { total: true },
    }),
    rawPrisma.invoice.count({ where }),
    rawPrisma.invoice.findMany({ where, select: { customerId: true }, distinct: ['customerId'] }),
    rawPrisma.expense.aggregate({
      where: { branchId: { in: branchIds }, spentAt: { gte: start, lte: end } },
      _sum: { amount: true },
    }),
  ]);

  const revenue = num(agg._sum.total);
  const commission = num(agg._sum.commissionTotal);
  const expenseTotal = num(expenses._sum.amount);

  return {
    revenue,
    commission,
    shopShare: num(agg._sum.shopTotal),
    discount: num(agg._sum.discount),
    expenses: expenseTotal,
    netProfit: round2(revenue - commission - expenseTotal),
    invoiceCount,
    uniqueCustomers: customerCount.filter((c) => c.customerId).length,
    averageTicket: round2(num(agg._avg.total)),
  };
}

/** Revenue bucketed by day / week / month for the trend chart. */
export async function revenueTimeSeries({ branchIds, start, end, granularity = 'day' }) {
  const invoices = await rawPrisma.invoice.findMany({
    where: {
      branchId: { in: branchIds },
      status: 'PAID',
      paidAt: { gte: start, lte: end },
    },
    select: { paidAt: true, total: true, commissionTotal: true, shopTotal: true },
    orderBy: { paidAt: 'asc' },
  });

  const format = { day: 'YYYY-MM-DD', week: 'YYYY-[W]WW', month: 'YYYY-MM' }[granularity] ?? 'YYYY-MM-DD';
  const buckets = groupBy(invoices, (i) => dayjs(i.paidAt).format(format));

  const series = [...buckets.entries()]
    .map(([bucket, rows]) => ({
      bucket,
      revenue: round2(rows.reduce((s, r) => s + num(r.total), 0)),
      commission: round2(rows.reduce((s, r) => s + num(r.commissionTotal), 0)),
      shopShare: round2(rows.reduce((s, r) => s + num(r.shopTotal), 0)),
      invoices: rows.length,
    }))
    .sort((a, b) => a.bucket.localeCompare(b.bucket));

  // Fill gaps so the chart shows real zeros rather than skipping days.
  if (granularity === 'day') {
    const filled = [];
    const map = new Map(series.map((s) => [s.bucket, s]));
    let cursor = dayjs(start).startOf('day');
    const last = dayjs(end).startOf('day');
    while (cursor.isBefore(last) || cursor.isSame(last)) {
      const key = cursor.format('YYYY-MM-DD');
      filled.push(map.get(key) ?? { bucket: key, revenue: 0, commission: 0, shopShare: 0, invoices: 0 });
      cursor = cursor.add(1, 'day');
    }
    return filled;
  }

  return series;
}

/** Per-barber performance: bookings, revenue produced, own commission, rating. */
export async function barberPerformance({ branchIds, start, end }) {
  const [invoiceItems, appointments, reviews, barbers] = await Promise.all([
    rawPrisma.invoiceItem.findMany({
      where: {
        invoice: {
          branchId: { in: branchIds },
          status: 'PAID',
          paidAt: { gte: start, lte: end },
        },
      },
      select: { barberId: true, lineTotal: true, commissionAmount: true, commissionPercent: true },
    }),
    rawPrisma.appointment.groupBy({
      by: ['barberId', 'status'],
      where: { branchId: { in: branchIds }, startAt: { gte: start, lte: end } },
      _count: true,
    }),
    rawPrisma.review.groupBy({
      by: ['barberId'],
      where: { branchId: { in: branchIds }, createdAt: { gte: start, lte: end } },
      _avg: { rating: true },
      _count: true,
    }),
    rawPrisma.user.findMany({
      where: {
        role: 'BARBER',
        OR: [
          { primaryBranchId: { in: branchIds } },
          { memberships: { some: { branchId: { in: branchIds } } } },
        ],
      },
      select: {
        id: true, fullName: true, fullNameAr: true, avatarUrl: true, status: true,
        primaryBranch: { select: { id: true, name: true, nameAr: true } },
        barberProfile: { select: { defaultCommission: true, ratingAvg: true, ratingCount: true } },
      },
    }),
  ]);

  const itemsByBarber = groupBy(invoiceItems, (i) => i.barberId);
  const reviewByBarber = new Map(reviews.map((r) => [r.barberId, r]));

  const apptByBarber = new Map();
  for (const row of appointments) {
    const entry = apptByBarber.get(row.barberId) ?? { total: 0, completed: 0, cancelled: 0, noShow: 0 };
    entry.total += row._count;
    if (row.status === 'COMPLETED') entry.completed += row._count;
    if (row.status === 'CANCELLED') entry.cancelled += row._count;
    if (row.status === 'NO_SHOW') entry.noShow += row._count;
    apptByBarber.set(row.barberId, entry);
  }

  return barbers
    .map((barber) => {
      const items = itemsByBarber.get(barber.id) ?? [];
      const revenue = round2(items.reduce((s, i) => s + num(i.lineTotal), 0));
      const commission = round2(items.reduce((s, i) => s + num(i.commissionAmount), 0));
      const appts = apptByBarber.get(barber.id) ?? { total: 0, completed: 0, cancelled: 0, noShow: 0 };
      const review = reviewByBarber.get(barber.id);

      return {
        barberId: barber.id,
        fullName: barber.fullName,
        fullNameAr: barber.fullNameAr,
        avatarUrl: barber.avatarUrl,
        status: barber.status,
        branch: barber.primaryBranch,
        revenue,
        commission,
        shopShare: round2(revenue - commission),
        commissionPercent: num(barber.barberProfile?.defaultCommission),
        servicesSold: items.length,
        appointments: appts.total,
        completed: appts.completed,
        cancelled: appts.cancelled,
        noShow: appts.noShow,
        rating: review?._avg.rating ? round2(review._avg.rating) : num(barber.barberProfile?.ratingAvg),
        reviewCount: review?._count ?? num(barber.barberProfile?.ratingCount),
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

/** Which services actually sell. */
export async function topServices({ branchIds, start, end, limit = 10 }) {
  const items = await rawPrisma.invoiceItem.findMany({
    where: {
      invoice: { branchId: { in: branchIds }, status: 'PAID', paidAt: { gte: start, lte: end } },
    },
    select: { serviceId: true, name: true, nameAr: true, quantity: true, lineTotal: true },
  });

  const grouped = groupBy(items, (i) => i.serviceId ?? i.name);

  return [...grouped.entries()]
    .map(([key, rows]) => ({
      serviceId: rows[0].serviceId ?? null,
      key,
      name: rows[0].name,
      nameAr: rows[0].nameAr ?? rows[0].name,
      quantity: rows.reduce((s, r) => s + r.quantity, 0),
      revenue: round2(rows.reduce((s, r) => s + num(r.lineTotal), 0)),
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

/** Attendance roll-up per employee. */
export async function attendanceReport({ branchIds, start, end }) {
  const records = await rawPrisma.attendance.findMany({
    where: { branchId: { in: branchIds }, workDate: { gte: start, lte: end } },
    include: {
      user: { select: { id: true, fullName: true, fullNameAr: true, avatarUrl: true, role: true } },
    },
    orderBy: { workDate: 'asc' },
  });

  const grouped = groupBy(records, (r) => r.userId);

  return [...grouped.values()]
    .map((rows) => {
      const user = rows[0].user;
      const present = rows.filter((r) => r.status === 'PRESENT').length;
      const late = rows.filter((r) => r.status === 'LATE').length;
      const absent = rows.filter((r) => r.status === 'ABSENT').length;
      const leave = rows.filter((r) => r.status === 'ON_LEAVE').length;

      const totalMinutes = rows.reduce((sum, r) => {
        if (!r.checkIn || !r.checkOut) return sum;
        return sum + dayjs(r.checkOut).diff(dayjs(r.checkIn), 'minute');
      }, 0);

      return {
        userId: user.id,
        fullName: user.fullName,
        fullNameAr: user.fullNameAr,
        avatarUrl: user.avatarUrl,
        role: user.role,
        daysRecorded: rows.length,
        present,
        late,
        absent,
        onLeave: leave,
        totalLateMinutes: rows.reduce((s, r) => s + r.minutesLate, 0),
        hoursWorked: round2(totalMinutes / 60),
        attendanceRate: rows.length ? round2(((present + late) / rows.length) * 100) : 0,
      };
    })
    .sort((a, b) => b.attendanceRate - a.attendanceRate);
}

/** Owner-only: side-by-side branch comparison. */
export async function branchComparison({ start, end }) {
  const branches = await rawPrisma.branch.findMany({
    where: { isActive: true },
    select: { id: true, name: true, nameAr: true, code: true, currency: true },
    orderBy: { name: 'asc' },
  });

  const results = await Promise.all(
    branches.map(async (branch) => {
      const [summary, staffCount, apptCount, rating] = await Promise.all([
        revenueSummary({ branchIds: [branch.id], start, end }),
        rawPrisma.user.count({
          where: {
            status: 'ACTIVE',
            OR: [{ primaryBranchId: branch.id }, { memberships: { some: { branchId: branch.id } } }],
          },
        }),
        rawPrisma.appointment.count({
          where: { branchId: branch.id, startAt: { gte: start, lte: end } },
        }),
        rawPrisma.review.aggregate({
          where: { branchId: branch.id, createdAt: { gte: start, lte: end } },
          _avg: { rating: true },
          _count: true,
        }),
      ]);

      return {
        branchId: branch.id,
        name: branch.name,
        nameAr: branch.nameAr,
        code: branch.code,
        currency: branch.currency,
        ...summary,
        staffCount,
        appointments: apptCount,
        rating: rating._avg.rating ? round2(rating._avg.rating) : 0,
        reviewCount: rating._count,
        revenuePerStaff: staffCount ? round2(summary.revenue / staffCount) : 0,
      };
    }),
  );

  return results.sort((a, b) => b.revenue - a.revenue);
}

/** A single barber's own numbers — what the barber dashboard shows. */
export async function myEarnings({ branchIds, barberId, start, end }) {
  const [items, appts, reviews, activeRule] = await Promise.all([
    rawPrisma.invoiceItem.findMany({
      where: {
        barberId,
        invoice: { branchId: { in: branchIds }, status: 'PAID', paidAt: { gte: start, lte: end } },
      },
      include: { invoice: { select: { paidAt: true, invoiceNumber: true } } },
      orderBy: { invoice: { paidAt: 'desc' } },
    }),
    rawPrisma.appointment.groupBy({
      by: ['status'],
      where: { barberId, branchId: { in: branchIds }, startAt: { gte: start, lte: end } },
      _count: true,
    }),
    rawPrisma.review.aggregate({
      where: { barberId, branchId: { in: branchIds } },
      _avg: { rating: true },
      _count: true,
    }),
    rawPrisma.commissionRule.findFirst({
      where: { barberId, branchId: { in: branchIds }, serviceId: null, effectiveTo: null },
      orderBy: { effectiveFrom: 'desc' },
    }),
  ]);

  const revenue = round2(items.reduce((s, i) => s + num(i.lineTotal), 0));
  const earnings = round2(items.reduce((s, i) => s + num(i.commissionAmount), 0));

  const byDay = groupBy(items, (i) => dayjs(i.invoice.paidAt).format('YYYY-MM-DD'));
  const series = [...byDay.entries()]
    .map(([bucket, rows]) => ({
      bucket,
      revenue: round2(rows.reduce((s, r) => s + num(r.lineTotal), 0)),
      earnings: round2(rows.reduce((s, r) => s + num(r.commissionAmount), 0)),
    }))
    .sort((a, b) => a.bucket.localeCompare(b.bucket));

  return {
    revenue,
    earnings,
    servicesSold: items.reduce((s, i) => s + i.quantity, 0),
    currentCommission: activeRule ? num(activeRule.percent) : 0,
    appointments: appts.reduce((s, a) => s + a._count, 0),
    completed: appts.find((a) => a.status === 'COMPLETED')?._count ?? 0,
    cancelled: appts.find((a) => a.status === 'CANCELLED')?._count ?? 0,
    rating: reviews._avg.rating ? round2(reviews._avg.rating) : 0,
    reviewCount: reviews._count,
    series,
    recentItems: items.slice(0, 15).map((i) => ({
      name: i.name,
      nameAr: i.nameAr,
      lineTotal: num(i.lineTotal),
      commissionAmount: num(i.commissionAmount),
      commissionPercent: num(i.commissionPercent),
      invoiceNumber: i.invoice.invoiceNumber,
      paidAt: i.invoice.paidAt,
    })),
  };
}
