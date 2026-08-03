import { useState } from 'react';
import { Scissors, Wallet, TrendingUp, Hash, FileSpreadsheet, FileText, Info } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch } from '../hooks/useApi.js';
import { downloadFile } from '../api/client.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, SectionHeader, Badge, EmptyState, LoadingBlock,
  ErrorBlock, DateRangeFilter, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { ComparisonBarChart } from '../components/charts.jsx';
import { formatMoney, formatNumber } from '../utils/format.js';

/**
 * The commission sheet — the answer to "what do I owe each barber this month".
 * Earnings come from the frozen per-line snapshots, so changing a rate today
 * never rewrites what was already earned.
 */
export default function Commissions() {
  const { can } = useAuth();
  const { t, lang, pick } = useI18n();
  const { toast, showToast, dismissToast } = useToast();

  const [range, setRange] = useState({ preset: 'month', from: '', to: '' });
  const [exporting, setExporting] = useState(null);

  const params = {
    ...(range.preset ? { preset: range.preset } : {}),
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
  };

  const { data, loading, error, reload } = useFetch('/reports/commissions', { params });

  const money = (v) => formatMoney(v, lang);
  const rows = data?.barbers ?? [];
  const totals = data?.totals;

  const doExport = async (format) => {
    setExporting(format);
    try {
      await downloadFile('/reports/export/commissions', { ...params, format }, `commissions.${format}`);
    } catch {
      showToast(t('common.error'), 'error');
    } finally {
      setExporting(null);
    }
  };

  return (
    <>
      <PageHeader title={t('commissions.title')} subtitle={t('commissions.subtitle')}>
        {can(P.REPORT_EXPORT) && (
          <>
            <button className="btn-secondary" onClick={() => doExport('xlsx')} disabled={Boolean(exporting)}>
              {exporting === 'xlsx' ? <Spinner /> : <FileSpreadsheet size={17} />}
              {t('reports.exportExcel')}
            </button>
            <button className="btn-secondary" onClick={() => doExport('pdf')} disabled={Boolean(exporting)}>
              {exporting === 'pdf' ? <Spinner /> : <FileText size={17} />}
              {t('reports.exportPdf')}
            </button>
          </>
        )}
      </PageHeader>

      <Card className="mb-4 !p-3">
        <DateRangeFilter value={range} onChange={setRange} />
      </Card>

      {loading ? (
        <LoadingBlock rows={6} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : (
        <>
          {totals && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
              <StatCard label={t('commissions.jobs')} value={formatNumber(totals.jobs, lang)} icon={Hash} accent="sky" />
              <StatCard label={t('commissions.revenue')} value={money(totals.revenue)} icon={TrendingUp} accent="gold" />
              <StatCard label={t('commissions.totalDue')} value={money(totals.earnings)} icon={Wallet} accent="violet" />
              <StatCard label={t('commissions.shopShare')} value={money(totals.shopShare)} accent="emerald" />
            </div>
          )}

          {rows.length === 0 ? (
            <Card>
              <EmptyState message={t('commissions.noData')} icon={Scissors} />
            </Card>
          ) : (
            <>
              {rows.some((r) => r.revenue > 0) && (
                <Card className="mb-4">
                  <SectionHeader title={t('dashboard.topBarbers')} />
                  <ComparisonBarChart
                    data={rows
                      .filter((r) => r.revenue > 0)
                      .map((r) => ({
                        ...r,
                        name: lang === 'ar' ? r.fullNameAr || r.fullName : r.fullName,
                      }))}
                    series={[
                      { key: 'revenue', label: t('commissions.revenue') },
                      { key: 'earnings', label: t('commissions.earnings') },
                    ]}
                    height={320}
                    formatter={money}
                  />
                </Card>
              )}

              <Card className="!p-0 overflow-hidden">
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t('commissions.barber')}</th>
                        <th className="hidden lg:table-cell">{t('common.branch')}</th>
                        <th className="text-center">{t('commissions.jobs')}</th>
                        <th className="text-end">{t('commissions.revenue')}</th>
                        <th className="text-center">{t('commissions.rate')}</th>
                        <th className="text-end">{t('commissions.earnings')}</th>
                        <th className="hidden md:table-cell text-end">{t('commissions.shopShare')}</th>
                        <th className="hidden xl:table-cell text-end">{t('commissions.avgTicket')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.barberId} className={row.isActive ? '' : 'opacity-60'}>
                          <td>
                            <div className="flex items-center gap-3">
                              <span
                                className="w-8 h-8 rounded-full grid place-items-center text-[10px] font-bold text-white shrink-0"
                                style={{ background: row.color ?? '#C9A227' }}
                              >
                                {row.fullName.slice(0, 2).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <p className="font-semibold truncate">
                                  {lang === 'ar' ? row.fullNameAr || row.fullName : row.fullName}
                                </p>
                                {!row.isActive && (
                                  <span className="text-[10px] text-ink-400">{t('common.inactive')}</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="hidden lg:table-cell text-sm text-ink-500">
                            {pick(row.branch)}
                          </td>
                          <td className="text-center tabular-nums font-semibold">
                            {formatNumber(row.jobs, lang)}
                          </td>
                          <td className="text-end tabular-nums font-semibold">{money(row.revenue)}</td>
                          <td className="text-center">
                            <span className="tabular-nums font-bold text-gold-600 dark:text-gold-400">
                              {row.commissionPercent}%
                            </span>
                            {/* If the rate moved mid-period, what was actually
                                paid differs from the current rate — show both. */}
                            {row.revenue > 0 &&
                              Math.abs(row.effectivePercent - row.commissionPercent) > 0.5 && (
                                <span
                                  className="block text-[10px] text-ink-400"
                                  title={t('commissions.effectiveHint')}
                                >
                                  ~{row.effectivePercent}%
                                </span>
                              )}
                          </td>
                          <td className="text-end tabular-nums font-extrabold text-violet-600 dark:text-violet-400">
                            {money(row.earnings)}
                          </td>
                          <td className="hidden md:table-cell text-end tabular-nums text-emerald-600 dark:text-emerald-400">
                            {money(row.shopShare)}
                          </td>
                          <td className="hidden xl:table-cell text-end tabular-nums text-ink-500">
                            {money(row.averageTicket)}
                          </td>
                        </tr>
                      ))}
                    </tbody>

                    {totals && (
                      <tfoot>
                        <tr>
                          <td className="hidden lg:table-cell" />
                          <td>{t('common.total')}</td>
                          <td className="text-center tabular-nums">{formatNumber(totals.jobs, lang)}</td>
                          <td className="text-end tabular-nums">{money(totals.revenue)}</td>
                          <td />
                          <td className="text-end tabular-nums text-violet-600 dark:text-violet-400">
                            {money(totals.earnings)}
                          </td>
                          <td className="hidden md:table-cell text-end tabular-nums text-emerald-600 dark:text-emerald-400">
                            {money(totals.shopShare)}
                          </td>
                          <td className="hidden xl:table-cell" />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </Card>

              <div className="mt-3 flex items-start gap-2 text-xs text-ink-500 dark:text-ink-400">
                <Info size={14} className="shrink-0 mt-0.5" />
                <p>{t('commissions.effectiveHint')}</p>
              </div>
            </>
          )}
        </>
      )}

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
