import { rawPrisma } from '../../db/prisma.js';
import { num, round2, dayjs, groupBy } from '../../utils/helpers.js';

/** Revenue, commission and shop-share totals for a window. */
export async function revenueSummary({ branchIds, start, end }) {
  const where = {
    branchId: { in: branchIds },
    status: 'PAID',
    paidAt: { gte: start, lte: end },
  };

  const [agg, invoiceCount, expenses] = await Promise.all([
    rawPrisma.invoice.aggregate({
      where,
      _sum: { total: true, commissionTotal: true, shopTotal: true, discount: true },
      _avg: { total: true },
    }),
    rawPrisma.invoice.count({ where }),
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
    averageTicket: round2(num(agg._avg.total)),
  };
}

/** Revenue bucketed by day / week / month for the trend chart. */
export async function revenueTimeSeries({ branchIds, start, end, granularity = 'day' }) {
  const invoices = await rawPrisma.invoice.findMany({
    where: { branchId: { in: branchIds }, status: 'PAID', paidAt: { gte: start, lte: end } },
    select: { paidAt: true, total: true, commissionTotal: true, shopTotal: true },
    orderBy: { paidAt: 'asc' },
  });

  const format =
    { day: 'YYYY-MM-DD', week: 'YYYY-[W]WW', month: 'YYYY-MM' }[granularity] ?? 'YYYY-MM-DD';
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

/**
 * The commission sheet: for every barber, how many jobs they did, how much
 * money they brought in, their rate, and what they are owed.
 *
 * Earnings come from the frozen per-line snapshots, not the barber's current
 * rate — so changing a rate today never rewrites last month's payroll.
 */
export async function barberCommissions({ branchIds, start, end }) {
  const [items, barbers] = await Promise.all([
    rawPrisma.invoiceItem.findMany({
      where: {
        invoice: { branchId: { in: branchIds }, status: 'PAID', paidAt: { gte: start, lte: end } },
      },
      select: {
        barberId: true,
        quantity: true,
        lineTotal: true,
        commissionAmount: true,
        commissionPercent: true,
      },
    }),
    rawPrisma.barber.findMany({
      where: { branchId: { in: branchIds } },
      select: {
        id: true,
        fullName: true,
        fullNameAr: true,
        color: true,
        isActive: true,
        commissionPercent: true,
        branch: { select: { id: true, name: true, nameAr: true, currency: true } },
      },
      orderBy: { fullName: 'asc' },
    }),
  ]);

  const byBarber = groupBy(items, (i) => i.barberId);

  const rows = barbers.map((barber) => {
    const own = byBarber.get(barber.id) ?? [];
    const revenue = round2(own.reduce((s, i) => s + num(i.lineTotal), 0));
    const earnings = round2(own.reduce((s, i) => s + num(i.commissionAmount), 0));
    const jobs = own.reduce((s, i) => s + i.quantity, 0);

    return {
      barberId: barber.id,
      fullName: barber.fullName,
      fullNameAr: barber.fullNameAr,
      color: barber.color,
      isActive: barber.isActive,
      branch: barber.branch,
      // Current rate, shown for reference alongside what was actually paid.
      commissionPercent: num(barber.commissionPercent),
      jobs,
      revenue,
      earnings,
      shopShare: round2(revenue - earnings),
      // Effective rate over the period — differs from the current rate if it
      // changed partway through.
      effectivePercent: revenue > 0 ? round2((earnings / revenue) * 100) : 0,
      averageTicket: jobs > 0 ? round2(revenue / jobs) : 0,
    };
  });

  return rows.sort((a, b) => b.revenue - a.revenue);
}

/** Which services actually sell. */
export async function topServices({ branchIds, start, end, limit = 20 }) {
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

/** Owner-only: side-by-side branch comparison. */
export async function branchComparison({ start, end }) {
  const branches = await rawPrisma.branch.findMany({
    where: { isActive: true },
    select: { id: true, name: true, nameAr: true, code: true, currency: true },
    orderBy: { name: 'asc' },
  });

  const results = await Promise.all(
    branches.map(async (branch) => {
      const [summary, barberCount] = await Promise.all([
        revenueSummary({ branchIds: [branch.id], start, end }),
        rawPrisma.barber.count({ where: { branchId: branch.id, isActive: true } }),
      ]);

      return {
        branchId: branch.id,
        name: branch.name,
        nameAr: branch.nameAr,
        code: branch.code,
        currency: branch.currency,
        ...summary,
        barberCount,
        revenuePerBarber: barberCount ? round2(summary.revenue / barberCount) : 0,
      };
    }),
  );

  return results.sort((a, b) => b.revenue - a.revenue);
}
