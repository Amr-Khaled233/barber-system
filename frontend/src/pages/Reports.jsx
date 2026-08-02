import { useState } from 'react';
import {
  BarChart3, FileText, FileSpreadsheet, TrendingUp, Wallet,
  Receipt, Users, Scissors, Building2, CalendarClock,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch } from '../hooks/useApi.js';
import { downloadFile } from '../api/client.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, SectionHeader, Avatar, EmptyState, LoadingBlock,
  ErrorBlock, DateRangeFilter, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { RevenueAreaChart, ComparisonBarChart, DonutChart } from '../components/charts.jsx';
import { formatMoney, formatNumber } from '../utils/format.js';

const TABS = [
  { key: 'revenue', icon: TrendingUp },
  { key: 'barbers', icon: Users },
  { key: 'services', icon: Scissors },
  { key: 'attendance', icon: CalendarClock },
  { key: 'comparison', icon: Building2, ownerOnly: true },
];

const ENDPOINTS = {
  revenue: '/reports/revenue',
  barbers: '/reports/barbers',
  services: '/reports/services',
  attendance: '/reports/attendance',
  comparison: '/reports/branch-comparison',
};

const EXPORT_TYPES = {
  revenue: 'revenue',
  barbers: 'barbers',
  services: 'services',
  attendance: 'attendance',
  comparison: 'branches',
};

export default function Reports() {
  const { can, isSuperAdmin } = useAuth();
  const { t, lang, pick } = useI18n();
  const { toast, showToast, dismissToast } = useToast();

  const [tab, setTab] = useState('revenue');
  const [range, setRange] = useState({ preset: 'month', from: '', to: '' });
  const [granularity, setGranularity] = useState('day');
  const [exporting, setExporting] = useState(null);

  const params = {
    ...(range.preset ? { preset: range.preset } : {}),
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
    ...(tab === 'revenue' ? { granularity } : {}),
  };

  const { data, loading, error, reload } = useFetch(ENDPOINTS[tab], { params, deps: [tab] });

  const money = (v) => formatMoney(v, lang);
  const visibleTabs = TABS.filter((item) => !item.ownerOnly || isSuperAdmin);

  const doExport = async (format) => {
    setExporting(format);
    try {
      await downloadFile(
        `/reports/export/${EXPORT_TYPES[tab]}`,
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

      {/* ---------- tabs ---------- */}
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

      {/* ---------- filters ---------- */}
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
                <StatCard label={t('reports.totalCommission')} value={money(data.summary.commission)} icon={Wallet} accent="violet" />
                <StatCard label={t('reports.totalExpenses')} value={money(data.summary.expenses)} icon={Receipt} accent="rose" />
                <StatCard label={t('reports.netProfit')} value={money(data.summary.netProfit)} icon={Wallet} accent="emerald" />
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
                <StatCard label={t('reports.invoiceCount')} value={formatNumber(data.summary.invoiceCount, lang)} accent="sky" />
                <StatCard label={t('reports.uniqueCustomers')} value={formatNumber(data.summary.uniqueCustomers, lang)} accent="sky" />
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

          {/* ================================================== BARBERS */}
          {tab === 'barbers' && (
            <>
              {data?.totals && (
                <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-4">
                  <StatCard label={t('reports.totalRevenue')} value={money(data.totals.revenue)} accent="gold" />
                  <StatCard label={t('reports.totalCommission')} value={money(data.totals.commission)} accent="violet" />
                  <StatCard label={t('nav.appointments')} value={formatNumber(data.totals.appointments, lang)} accent="sky" />
                </div>
              )}

              {data?.barbers?.length ? (
                <>
                  <Card className="mb-4">
                    <SectionHeader title={t('reports.barbers')} />
                    <ComparisonBarChart
                      data={data.barbers.slice(0, 10).map((b) => ({
                        ...b,
                        name: lang === 'ar' ? b.fullNameAr || b.fullName : b.fullName,
                      }))}
                      series={[
                        { key: 'revenue', label: t('reports.totalRevenue') },
                        { key: 'commission', label: t('reports.totalCommission') },
                      ]}
                      height={320}
                      formatter={money}
                    />
                  </Card>

                  <Card className="!p-0 overflow-hidden">
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>{t('appointments.barber')}</th>
                            <th className="hidden lg:table-cell">{t('common.branch')}</th>
                            <th className="text-end">{t('nav.appointments')}</th>
                            <th className="hidden sm:table-cell text-end">{t('reports.completedJobs')}</th>
                            <th className="text-end">{t('reports.totalRevenue')}</th>
                            <th className="hidden sm:table-cell text-end">{t('staff.commission')}</th>
                            <th className="text-end">{t('invoices.commission')}</th>
                            <th className="hidden md:table-cell text-end">{t('reviews.rating')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.barbers.map((barber) => (
                            <tr key={barber.barberId}>
                              <td>
                                <div className="flex items-center gap-2.5">
                                  <Avatar name={barber.fullName} src={barber.avatarUrl} size="xs" />
                                  <span className="text-sm font-semibold truncate max-w-[140px]">
                                    {lang === 'ar' ? barber.fullNameAr || barber.fullName : barber.fullName}
                                  </span>
                                </div>
                              </td>
                              <td className="hidden lg:table-cell text-xs text-ink-500">
                                {pick(barber.branch)}
                              </td>
                              <td className="text-end tabular-nums">{formatNumber(barber.appointments, lang)}</td>
                              <td className="hidden sm:table-cell text-end tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatNumber(barber.completed, lang)}
                              </td>
                              <td className="text-end font-bold tabular-nums">{money(barber.revenue)}</td>
                              <td className="hidden sm:table-cell text-end tabular-nums">{barber.commissionPercent}%</td>
                              <td className="text-end tabular-nums text-gold-600 dark:text-gold-400">
                                {money(barber.commission)}
                              </td>
                              <td className="hidden md:table-cell text-end tabular-nums">
                                {barber.rating ? `${barber.rating} ★` : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </>
              ) : (
                <Card><EmptyState message={t('common.noData')} icon={Users} /></Card>
              )}
            </>
          )}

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
                          <th>{t('earnings.service')}</th>
                          <th className="text-end">{t('reports.timesSold')}</th>
                          <th className="text-end">{t('reports.totalRevenue')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.services.map((service) => (
                          <tr key={service.key}>
                            <td className="font-medium text-sm">
                              {lang === 'ar' ? service.nameAr : service.name}
                            </td>
                            <td className="text-end tabular-nums">{formatNumber(service.quantity, lang)}</td>
                            <td className="text-end font-bold tabular-nums">{money(service.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            ) : (
              <Card><EmptyState message={t('common.noData')} icon={Scissors} /></Card>
            ))}

          {/* =============================================== ATTENDANCE */}
          {tab === 'attendance' &&
            (data?.attendance?.length ? (
              <Card className="!p-0 overflow-hidden">
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t('schedule.employee')}</th>
                        <th className="hidden sm:table-cell">{t('common.role')}</th>
                        <th className="text-end">{t('reports.daysRecorded')}</th>
                        <th className="text-end">{t('schedule.statusPRESENT')}</th>
                        <th className="text-end">{t('schedule.statusLATE')}</th>
                        <th className="text-end">{t('schedule.statusABSENT')}</th>
                        <th className="hidden md:table-cell text-end">{t('schedule.hoursWorked')}</th>
                        <th className="text-end">{t('reports.attendanceRate')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.attendance.map((row) => (
                        <tr key={row.userId}>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <Avatar name={row.fullName} src={row.avatarUrl} size="xs" />
                              <span className="text-sm font-semibold truncate max-w-[140px]">
                                {lang === 'ar' ? row.fullNameAr || row.fullName : row.fullName}
                              </span>
                            </div>
                          </td>
                          <td className="hidden sm:table-cell text-xs text-ink-500">{t(`roles.${row.role}`)}</td>
                          <td className="text-end tabular-nums">{row.daysRecorded}</td>
                          <td className="text-end tabular-nums text-emerald-600 dark:text-emerald-400">{row.present}</td>
                          <td className="text-end tabular-nums text-amber-600 dark:text-amber-400">{row.late}</td>
                          <td className="text-end tabular-nums text-red-600 dark:text-red-400">{row.absent}</td>
                          <td className="hidden md:table-cell text-end tabular-nums">{row.hoursWorked}</td>
                          <td className="text-end">
                            <div className="inline-flex items-center gap-2">
                              <div className="w-14 h-1.5 rounded-full bg-ink-200 dark:bg-ink-700 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gold-500"
                                  style={{ width: `${row.attendanceRate}%` }}
                                />
                              </div>
                              <span className="text-xs font-bold tabular-nums w-10">{row.attendanceRate}%</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ) : (
              <Card><EmptyState message={t('schedule.noAttendance')} icon={CalendarClock} /></Card>
            ))}

          {/* =============================================== COMPARISON */}
          {tab === 'comparison' &&
            (isSuperAdmin ? (
              data?.branches?.length ? (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
                    <StatCard label={t('reports.totalRevenue')} value={money(data.totals.revenue)} icon={TrendingUp} accent="gold" />
                    <StatCard label={t('reports.totalCommission')} value={money(data.totals.commission)} accent="violet" />
                    <StatCard label={t('reports.netProfit')} value={money(data.totals.netProfit)} accent="emerald" />
                    <StatCard label={t('branches.employees')} value={formatNumber(data.totals.staffCount, lang)} icon={Users} accent="sky" />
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
                            <th className="hidden lg:table-cell text-end">{t('reports.invoiceCount')}</th>
                            <th className="hidden lg:table-cell text-end">{t('reports.revenuePerStaff')}</th>
                            <th className="hidden xl:table-cell text-end">{t('reviews.rating')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.branches.map((branch) => (
                            <tr key={branch.branchId}>
                              <td>
                                <p className="font-semibold text-sm">{pick(branch)}</p>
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
                              <td className="hidden lg:table-cell text-end tabular-nums">
                                {formatNumber(branch.invoiceCount, lang)}
                              </td>
                              <td className="hidden lg:table-cell text-end tabular-nums">
                                {money(branch.revenuePerStaff)}
                              </td>
                              <td className="hidden xl:table-cell text-end tabular-nums">
                                {branch.rating ? `${branch.rating} ★` : '—'}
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
              )
            ) : (
              <Card><EmptyState message={t('reports.ownerOnly')} icon={Building2} /></Card>
            ))}
        </>
      )}

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
