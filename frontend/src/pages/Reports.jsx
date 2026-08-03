import { useState } from 'react';
import {
  BarChart3, FileText, FileSpreadsheet, TrendingUp, Wallet,
  Receipt, Percent, Tag, Building2,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch } from '../hooks/useApi.js';
import { downloadFile } from '../api/client.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, SectionHeader, EmptyState, LoadingBlock,
  ErrorBlock, DateRangeFilter, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { RevenueAreaChart, ComparisonBarChart, DonutChart } from '../components/charts.jsx';
import { formatMoney, formatNumber } from '../utils/format.js';

const TABS = [
  { key: 'revenue', icon: TrendingUp, endpoint: '/reports/revenue', exportType: 'revenue' },
  { key: 'commissions', icon: Percent, endpoint: '/reports/commissions', exportType: 'commissions' },
  { key: 'services', icon: Tag, endpoint: '/reports/services', exportType: 'services' },
  {
    key: 'comparison',
    icon: Building2,
    endpoint: '/reports/branch-comparison',
    exportType: 'branches',
    ownerOnly: true,
  },
];

export default function Reports() {
  const { can, isOwner } = useAuth();
  const { t, lang, pick } = useI18n();
  const { toast, showToast, dismissToast } = useToast();

  const [tab, setTab] = useState('revenue');
  const [range, setRange] = useState({ preset: 'month', from: '', to: '' });
  const [granularity, setGranularity] = useState('day');
  const [exporting, setExporting] = useState(null);

  const activeTab = TABS.find((x) => x.key === tab);

  const params = {
    ...(range.preset ? { preset: range.preset } : {}),
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
    ...(tab === 'revenue' ? { granularity } : {}),
  };

  const { data, loading, error, reload } = useFetch(activeTab.endpoint, { params, deps: [tab] });

  const money = (v) => formatMoney(v, lang);
  const visibleTabs = TABS.filter((item) => !item.ownerOnly || isOwner);

  const doExport = async (format) => {
    setExporting(format);
    try {
      await downloadFile(
        `/reports/export/${activeTab.exportType}`,
        { ...params, format },
        `${tab}-report.${format}`,
      );
    } catch {
      showToast(t('common.error'), 'error');
    } finally {
      setExporting(null);
    }
  };

  return (
    <>
      <PageHeader title={t('reports.title')} subtitle={t('reports.subtitle')}>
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

      <div className="flex gap-1 mb-4 p-1 rounded-xl bg-ink-100 dark:bg-ink-800/60 overflow-x-auto">
        {visibleTabs.map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold
                        whitespace-nowrap transition-colors ${
                          tab === item.key
                            ? 'bg-white dark:bg-ink-900 shadow-sm'
                            : 'text-ink-500 hover:text-ink-700 dark:hover:text-ink-200'
                        }`}
          >
            <item.icon size={15} />
            {t(`reports.${item.key}`)}
          </button>
        ))}
      </div>

      <Card className="mb-4 !p-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <DateRangeFilter value={range} onChange={setRange} />
          {tab === 'revenue' && (
            <div>
              <label className="label !mb-1">{t('reports.granularity')}</label>
              <select
                className="input !py-2 !w-auto text-xs"
                value={granularity}
                onChange={(e) => setGranularity(e.target.value)}
              >
                <option value="day">{t('reports.daily')}</option>
                <option value="week">{t('reports.weekly')}</option>
                <option value="month">{t('reports.monthly')}</option>
              </select>
            </div>
          )}
        </div>
      </Card>

      {loading ? (
        <LoadingBlock rows={6} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : (
        <>
          {/* ================================================== REVENUE */}
          {tab === 'revenue' && data?.summary && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
                <StatCard label={t('reports.totalRevenue')} value={money(data.summary.revenue)} icon={TrendingUp} accent="gold" />
                <StatCard label={t('reports.totalCommission')} value={money(data.summary.commission)} icon={Percent} accent="violet" />
                <StatCard label={t('reports.totalExpenses')} value={money(data.summary.expenses)} icon={Receipt} accent="rose" />
                <StatCard label={t('reports.netProfit')} value={money(data.summary.netProfit)} icon={Wallet} accent="emerald" />
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-4">
                <StatCard label={t('reports.invoiceCount')} value={formatNumber(data.summary.invoiceCount, lang)} accent="sky" />
                <StatCard label={t('reports.averageTicket')} value={money(data.summary.averageTicket)} accent="amber" />
                <StatCard label={t('reports.shopShare')} value={money(data.summary.shopShare)} accent="emerald" />
              </div>

              <Card>
                <SectionHeader title={t('dashboard.revenueTrend')} />
                {data.series?.length ? (
                  <RevenueAreaChart
                    data={data.series}
                    series={[
                      { key: 'revenue', label: t('reports.totalRevenue') },
                      { key: 'commission', label: t('reports.totalCommission') },
                      { key: 'shopShare', label: t('reports.shopShare') },
                    ]}
                    height={320}
                    formatter={money}
                  />
                ) : (
                  <EmptyState message={t('common.noData')} icon={BarChart3} />
                )}
              </Card>
            </>
          )}

          {/* ============================================== COMMISSIONS */}
          {tab === 'commissions' &&
            (data?.barbers?.length ? (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
                  <StatCard label={t('commissions.jobs')} value={formatNumber(data.totals.jobs, lang)} accent="sky" />
                  <StatCard label={t('commissions.revenue')} value={money(data.totals.revenue)} accent="gold" />
                  <StatCard label={t('commissions.totalDue')} value={money(data.totals.earnings)} accent="violet" />
                  <StatCard label={t('commissions.shopShare')} value={money(data.totals.shopShare)} accent="emerald" />
                </div>

                <Card className="!p-0 overflow-hidden">
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{t('commissions.barber')}</th>
                          <th className="text-center">{t('commissions.jobs')}</th>
                          <th className="text-end">{t('commissions.revenue')}</th>
                          <th className="text-center">{t('commissions.rate')}</th>
                          <th className="text-end">{t('commissions.earnings')}</th>
                          <th className="hidden sm:table-cell text-end">{t('commissions.shopShare')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.barbers.map((row) => (
                          <tr key={row.barberId}>
                            <td>
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ background: row.color ?? '#C9A227' }}
                                />
                                <span className="font-semibold truncate">
                                  {lang === 'ar' ? row.fullNameAr || row.fullName : row.fullName}
                                </span>
                              </div>
                            </td>
                            <td className="text-center tabular-nums">{formatNumber(row.jobs, lang)}</td>
                            <td className="text-end tabular-nums font-semibold">{money(row.revenue)}</td>
                            <td className="text-center tabular-nums text-gold-600 dark:text-gold-400 font-bold">
                              {row.commissionPercent}%
                            </td>
                            <td className="text-end tabular-nums font-bold text-violet-600 dark:text-violet-400">
                              {money(row.earnings)}
                            </td>
                            <td className="hidden sm:table-cell text-end tabular-nums text-emerald-600 dark:text-emerald-400">
                              {money(row.shopShare)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            ) : (
              <Card><EmptyState message={t('commissions.noData')} icon={Percent} /></Card>
            ))}

          {/* ================================================= SERVICES */}
          {tab === 'services' &&
            (data?.services?.length ? (
              <div className="grid lg:grid-cols-2 gap-4">
                <Card>
                  <SectionHeader title={t('reports.services')} />
                  <DonutChart
                    data={data.services.slice(0, 7).map((s) => ({
                      name: lang === 'ar' ? s.nameAr : s.name,
                      value: s.revenue,
                    }))}
                    height={300}
                    formatter={money}
                  />
                </Card>

                <Card className="!p-0 overflow-hidden">
                  <div className="p-4 pb-0">
                    <SectionHeader title={t('reports.timesSold')} />
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{t('services.title')}</th>
                          <th className="text-center">{t('reports.timesSold')}</th>
                          <th className="text-end">{t('reports.totalRevenue')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.services.map((service) => (
                          <tr key={service.key}>
                            <td className="font-medium text-sm">
                              {lang === 'ar' ? service.nameAr : service.name}
                            </td>
                            <td className="text-center tabular-nums">
                              {formatNumber(service.quantity, lang)}
                            </td>
                            <td className="text-end font-bold tabular-nums">{money(service.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            ) : (
              <Card><EmptyState message={t('common.noData')} icon={Tag} /></Card>
            ))}

          {/* =============================================== COMPARISON */}
          {tab === 'comparison' &&
            (data?.branches?.length ? (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
                  <StatCard label={t('reports.totalRevenue')} value={money(data.totals.revenue)} icon={TrendingUp} accent="gold" />
                  <StatCard label={t('reports.totalCommission')} value={money(data.totals.commission)} accent="violet" />
                  <StatCard label={t('reports.netProfit')} value={money(data.totals.netProfit)} accent="emerald" />
                  <StatCard label={t('nav.barbers')} value={formatNumber(data.totals.barberCount, lang)} accent="sky" />
                </div>

                <Card className="mb-4">
                  <SectionHeader title={t('reports.comparison')} />
                  <ComparisonBarChart
                    data={data.branches.map((b) => ({ ...b, name: pick(b) }))}
                    series={[
                      { key: 'revenue', label: t('reports.totalRevenue') },
                      { key: 'netProfit', label: t('reports.netProfit') },
                      { key: 'expenses', label: t('reports.totalExpenses') },
                    ]}
                    height={340}
                    formatter={money}
                  />
                </Card>

                <Card className="!p-0 overflow-hidden">
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>{t('common.branch')}</th>
                          <th className="text-end">{t('reports.totalRevenue')}</th>
                          <th className="hidden sm:table-cell text-end">{t('reports.totalCommission')}</th>
                          <th className="hidden md:table-cell text-end">{t('reports.totalExpenses')}</th>
                          <th className="text-end">{t('reports.netProfit')}</th>
                          <th className="hidden lg:table-cell text-center">{t('nav.barbers')}</th>
                          <th className="hidden xl:table-cell text-end">{t('reports.revenuePerBarber')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.branches.map((branch) => (
                          <tr key={branch.branchId}>
                            <td>
                              <p className="font-semibold">{pick(branch)}</p>
                              <p className="text-[10px] text-ink-500">{branch.code}</p>
                            </td>
                            <td className="text-end font-bold tabular-nums">{money(branch.revenue)}</td>
                            <td className="hidden sm:table-cell text-end tabular-nums text-gold-600 dark:text-gold-400">
                              {money(branch.commission)}
                            </td>
                            <td className="hidden md:table-cell text-end tabular-nums text-rose-600 dark:text-rose-400">
                              {money(branch.expenses)}
                            </td>
                            <td className="text-end font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                              {money(branch.netProfit)}
                            </td>
                            <td className="hidden lg:table-cell text-center tabular-nums">
                              {formatNumber(branch.barberCount, lang)}
                            </td>
                            <td className="hidden xl:table-cell text-end tabular-nums">
                              {money(branch.revenuePerBarber)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            ) : (
              <Card><EmptyState message={t('common.noData')} icon={Building2} /></Card>
            ))}
        </>
      )}

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
