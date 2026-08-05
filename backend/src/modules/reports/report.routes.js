import { Router } from 'express';

import { requirePermission } from '../../middleware/authorize.js';
import { requireGlobalScope } from '../../middleware/tenant.js';
import { runUnscoped } from '../../db/context.js';
import { asyncHandler, forbidden } from '../../utils/errors.js';
import { P } from '../../auth/permissions.js';
import { resolveDateRange, dayjs, round2 } from '../../utils/helpers.js';
import { recordAudit } from '../../services/audit.service.js';
import {
  revenueSummary,
  revenueTimeSeries,
  barberCommissions,
  topServices,
  branchComparison,
} from './report.service.js';
import { buildExcel, buildPdf } from './export.service.js';

const router = Router();

function reportContext(req) {
  const { start, end } = resolveDateRange({
    from: req.query.from,
    to: req.query.to,
    preset: req.query.preset,
  });
  return { branchIds: req.branchScope.branchIds, start, end };
}

const fmtRange = (start, end) =>
  `${dayjs(start).format('DD MMM YYYY')} — ${dayjs(end).format('DD MMM YYYY')}`;

// ------------------------------------------------------------- GET /revenue
router.get(
  '/revenue',
  requirePermission(P.REPORT_VIEW),
  asyncHandler(async (req, res) => {
    const ctx = reportContext(req);
    const granularity = ['day', 'week', 'month'].includes(req.query.granularity)
      ? req.query.granularity
      : 'day';

    const [summary, series, services] = await Promise.all([
      revenueSummary(ctx),
      revenueTimeSeries({ ...ctx, granularity }),
      topServices({ ...ctx, limit: 8 }),
    ]);

    res.json({ range: { start: ctx.start, end: ctx.end }, summary, series, topServices: services });
  }),
);

// --------------------------------------------------------- GET /commissions
router.get(
  '/commissions',
  requirePermission(P.REPORT_COMMISSION),
  asyncHandler(async (req, res) => {
    const ctx = reportContext(req);
    const rows = await barberCommissions(ctx);

    res.json({
      range: { start: ctx.start, end: ctx.end },
      barbers: rows,
      totals: {
        jobs: rows.reduce((s, r) => s + r.jobs, 0),
        revenue: round2(rows.reduce((s, r) => s + r.revenue, 0)),
        earnings: round2(rows.reduce((s, r) => s + r.earnings, 0)),
        shopShare: round2(rows.reduce((s, r) => s + r.shopShare, 0)),
      },
    });
  }),
);

// ------------------------------------------------------------ GET /services
router.get(
  '/services',
  requirePermission(P.REPORT_VIEW),
  asyncHandler(async (req, res) => {
    const ctx = reportContext(req);
    const rows = await topServices({ ...ctx, limit: Number(req.query.limit) || 30 });
    res.json({ range: { start: ctx.start, end: ctx.end }, services: rows });
  }),
);

// ------------------------------- GET /branch-comparison  (OWNER only)
router.get(
  '/branch-comparison',
  requireGlobalScope,
  requirePermission(P.REPORT_VIEW),
  asyncHandler(async (req, res) => {
    const { start, end } = resolveDateRange({
      from: req.query.from,
      to: req.query.to,
      preset: req.query.preset,
    });

    // Deliberate cross-branch read — allowed only for the owner.
    const branches = await runUnscoped(() => branchComparison({ start, end }));

    res.json({
      range: { start, end },
      branches,
      totals: {
        revenue: round2(branches.reduce((s, b) => s + b.revenue, 0)),
        commission: round2(branches.reduce((s, b) => s + b.commission, 0)),
        netProfit: round2(branches.reduce((s, b) => s + b.netProfit, 0)),
        barberCount: branches.reduce((s, b) => s + b.barberCount, 0),
      },
    });
  }),
);

// ============================================================== EXPORTS

const CURRENCY_FMT = '#,##0.00';

async function collectExportData(req, type) {
  const ctx = reportContext(req);

  switch (type) {
    case 'commissions': {
      const rows = await barberCommissions(ctx);
      return {
        title: 'Barber Commission Report',
        columns: [
          { header: 'Barber', key: 'fullName', width: 24 },
          { header: 'Branch', key: 'branchName', width: 18 },
          { header: 'Jobs', key: 'jobs', width: 10, align: 'right' },
          { header: 'Revenue', key: 'revenue', width: 15, numFmt: CURRENCY_FMT, align: 'right' },
          { header: 'Rate %', key: 'commissionPercent', width: 10, align: 'right' },
          { header: 'Earned', key: 'earnings', width: 15, numFmt: CURRENCY_FMT, align: 'right' },
          { header: 'Shop Share', key: 'shopShare', width: 15, numFmt: CURRENCY_FMT, align: 'right' },
        ],
        rows: rows.map((r) => ({ ...r, branchName: r.branch?.name ?? '-' })),
        totals: {
          fullName: 'TOTAL',
          jobs: rows.reduce((s, r) => s + r.jobs, 0),
          revenue: round2(rows.reduce((s, r) => s + r.revenue, 0)),
          earnings: round2(rows.reduce((s, r) => s + r.earnings, 0)),
          shopShare: round2(rows.reduce((s, r) => s + r.shopShare, 0)),
        },
        ctx,
      };
    }

    case 'services': {
      const rows = await topServices({ ...ctx, limit: 200 });
      return {
        title: 'Service Sales Report',
        columns: [
          { header: 'Service', key: 'name', width: 28 },
          { header: 'Service (AR)', key: 'nameAr', width: 28, arabicOnly: true },
          { header: 'Times Sold', key: 'quantity', width: 14, align: 'right' },
          { header: 'Revenue', key: 'revenue', width: 16, numFmt: CURRENCY_FMT, align: 'right' },
        ],
        rows,
        totals: {
          name: 'TOTAL',
          quantity: rows.reduce((s, r) => s + r.quantity, 0),
          revenue: round2(rows.reduce((s, r) => s + r.revenue, 0)),
        },
        ctx,
      };
    }

    case 'branches': {
      if (!req.user.isOwner) throw forbidden('Owner access required');
      const rows = await runUnscoped(() => branchComparison({ start: ctx.start, end: ctx.end }));
      return {
        title: 'Branch Comparison Report',
        columns: [
          { header: 'Branch', key: 'name', width: 22 },
          { header: 'Code', key: 'code', width: 10 },
          { header: 'Revenue', key: 'revenue', width: 15, numFmt: CURRENCY_FMT, align: 'right' },
          { header: 'Commission', key: 'commission', width: 15, numFmt: CURRENCY_FMT, align: 'right' },
          { header: 'Expenses', key: 'expenses', width: 14, numFmt: CURRENCY_FMT, align: 'right' },
          { header: 'Net Profit', key: 'netProfit', width: 15, numFmt: CURRENCY_FMT, align: 'right' },
          { header: 'Invoices', key: 'invoiceCount', width: 11, align: 'right' },
          { header: 'Barbers', key: 'barberCount', width: 10, align: 'right' },
        ],
        rows,
        totals: {
          name: 'TOTAL',
          revenue: round2(rows.reduce((s, r) => s + r.revenue, 0)),
          commission: round2(rows.reduce((s, r) => s + r.commission, 0)),
          netProfit: round2(rows.reduce((s, r) => s + r.netProfit, 0)),
        },
        ctx,
      };
    }

    case 'revenue':
    default: {
      const [summary, series] = await Promise.all([
        revenueSummary(ctx),
        revenueTimeSeries({ ...ctx, granularity: 'day' }),
      ]);
      return {
        title: 'Revenue Report',
        columns: [
          { header: 'Date', key: 'bucket', width: 16 },
          { header: 'Invoices', key: 'invoices', width: 12, align: 'right' },
          { header: 'Revenue', key: 'revenue', width: 16, numFmt: CURRENCY_FMT, align: 'right' },
          { header: 'Commission', key: 'commission', width: 16, numFmt: CURRENCY_FMT, align: 'right' },
          { header: 'Shop Share', key: 'shopShare', width: 16, numFmt: CURRENCY_FMT, align: 'right' },
        ],
        rows: series,
        totals: {
          bucket: 'TOTAL',
          invoices: summary.invoiceCount,
          revenue: summary.revenue,
          commission: summary.commission,
          shopShare: summary.shopShare,
        },
        summary,
        ctx,
      };
    }
  }
}

router.get(
  '/export/:type',
  requirePermission(P.REPORT_EXPORT),
  asyncHandler(async (req, res) => {
    const type = req.params.type;
    const format = (req.query.format ?? 'xlsx').toLowerCase();

    const data = await collectExportData(req, type);
    const subtitle = fmtRange(data.ctx.start, data.ctx.end);
    const filename = `${type}-report-${dayjs(data.ctx.start).format('YYYYMMDD')}-${dayjs(data.ctx.end).format('YYYYMMDD')}`;

    await recordAudit({
      req,
      action: 'report.export',
      entityType: 'Report',
      entityId: type,
      after: { format, range: subtitle },
    });

    if (format === 'pdf') {
      // Arabic-only columns carry nothing a Latin-font PDF can render, so drop
      // them entirely instead of printing a column of dashes.
      const pdfColumns = data.columns.filter((c) => !c.arabicOnly);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);

      const meta = data.summary
        ? [
            { label: 'Revenue', value: data.summary.revenue.toLocaleString() },
            { label: 'Commission', value: data.summary.commission.toLocaleString() },
            { label: 'Net Profit', value: data.summary.netProfit.toLocaleString() },
            { label: 'Invoices', value: data.summary.invoiceCount },
          ]
        : [];

      buildPdf(
        {
          title: data.title,
          subtitle,
          meta,
          sections: [{ title: data.title, columns: pdfColumns, rows: data.rows, totals: data.totals }],
        },
        res,
      );
      return;
    }

    const buffer = await buildExcel({
      title: data.title,
      subtitle,
      sheets: [
        { name: type, title: data.title, columns: data.columns, rows: data.rows, totals: data.totals },
      ],
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
    res.send(Buffer.from(buffer));
  }),
);

export default router;
