import { Link } from 'react-router-dom';
import {
  Wallet, TrendingUp, Receipt, Scissors, Building2, Plus, Percent,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, SectionHeader, PageHeader, EmptyState, LoadingBlock, ErrorBlock,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { RevenueAreaChart, ComparisonBarChart } from '../components/charts.jsx';
import { formatMoney, formatNumber, formatTime } from '../utils/format.js';

export default function Dashboard() {
  const { user, can } = useAuth();
  const { t, lang, pick } = useI18n();
  const { data, loading, error, reload } = useFetch('/dashboard');

  const money = (v) => formatMoney(v, lang);

  if (loading) {
    return (
      <>
        <div className="skeleton h-10 w-64 mb-6" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-28" />
          ))}
        </div>
        <LoadingBlock rows={4} />
      </>
    );
  }

  if (error) return <ErrorBlock message={error} onRetry={reload} />;

  const stats = data?.stats ?? {};
  const displayName = lang === 'ar' ? user?.fullNameAr || user?.fullName : user?.fullName;
  const firstName = displayName?.split(' ')[0] ?? '';

  // ============================================================ CASHIER
  if (data?.role === 'CASHIER') {
    return (
      <>
        <PageHeader
          title={t('dashboard.greeting', { name: firstName })}
          subtitle={t('dashboard.overview')}
        >
          <Link to="/invoices" className="btn-primary">
            <Plus size={17} />
            {t('dashboard.newInvoice')}
          </Link>
        </PageHeader>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          <StatCard label={t('dashboard.todayRevenue')} value={money(stats.todayRevenue)} icon={Receipt} accent="gold" />
          <StatCard label={t('dashboard.todayInvoices')} value={formatNumber(stats.todayInvoices, lang)} accent="sky" />
          <StatCard label={t('dashboard.myRevenue')} value={money(stats.myRevenue)} icon={Wallet} accent="emerald" />
          <StatCard label={t('dashboard.activeBarbers')} value={formatNumber(stats.activeBarbers, lang)} icon={Scissors} accent="violet" />
        </div>

        <Card className="!p-0 overflow-hidden">
          <div className="p-4 pb-0">
            <SectionHeader
              title={t('dashboard.recentInvoices')}
              action={
                <Link to="/invoices" className="text-xs font-semibold text-gold-600 dark:text-gold-400">
                  {t('common.view')}
                </Link>
              }
            />
          </div>

          {data.recentInvoices?.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('invoices.invoiceNumber')}</th>
                    <th>{t('invoices.barber')}</th>
                    <th className="hidden sm:table-cell">{t('invoices.customer')}</th>
                    <th className="text-end">{t('invoices.total')}</th>
                    <th className="text-center">{t('common.date')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="font-bold text-sm" dir="ltr">{inv.invoiceNumber}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ background: inv.barber?.color ?? '#C9A227' }}
                          />
                          <span className="text-sm truncate">
                            {lang === 'ar'
                              ? inv.barber?.fullNameAr || inv.barber?.fullName
                              : inv.barber?.fullName}
                          </span>
                        </div>
                      </td>
                      <td className="hidden sm:table-cell text-sm">{inv.customerName ?? '—'}</td>
                      <td className="text-end font-bold tabular-nums">{money(inv.total)}</td>
                      <td className="text-center text-xs text-ink-500">{formatTime(inv.paidAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState message={t('dashboard.noInvoicesToday')} icon={Receipt} />
          )}
        </Card>
      </>
    );
  }

  // ============================================================== OWNER
  return (
    <>
      <PageHeader
        title={t('dashboard.greeting', { name: firstName })}
        subtitle={t('dashboard.overview')}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
        <StatCard label={t('dashboard.todayRevenue')} value={money(stats.todayRevenue)} hint={`${stats.todayInvoices ?? 0} ${t('nav.invoices')}`} icon={Receipt} accent="gold" />
        <StatCard label={t('dashboard.monthRevenue')} value={money(stats.revenue)} icon={TrendingUp} accent="emerald" />
        <StatCard label={t('dashboard.commissions')} value={money(stats.commission)} icon={Percent} accent="violet" />
        <StatCard label={t('dashboard.netProfit')} value={money(stats.netProfit)} icon={Wallet} accent="sky" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label={t('dashboard.activeBarbers')} value={formatNumber(stats.activeBarbers, lang)} icon={Scissors} accent="gold" />
        <StatCard label={t('dashboard.activeBranches')} value={formatNumber(stats.activeBranches, lang)} icon={Building2} accent="sky" />
        <StatCard label={t('reports.invoiceCount')} value={formatNumber(stats.invoiceCount, lang)} accent="emerald" />
        <StatCard label={t('dashboard.avgTicket')} value={money(stats.averageTicket)} accent="amber" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mb-5">
        <Card className="lg:col-span-2">
          <SectionHeader title={t('dashboard.revenueTrend')} subtitle={t('common.thisMonth')} />
          <RevenueAreaChart
            data={data.series ?? []}
            series={[
              { key: 'revenue', label: t('reports.totalRevenue') },
              { key: 'commission', label: t('reports.totalCommission') },
            ]}
            formatter={money}
          />
        </Card>

        <Card>
          <SectionHeader
            title={t('dashboard.topBarbers')}
            action={
              <Link to="/commissions" className="text-xs font-semibold text-gold-600 dark:text-gold-400">
                {t('common.view')}
              </Link>
            }
          />
          {data.barbers?.length ? (
            <div className="space-y-3">
              {data.barbers.map((barber, index) => (
                <div key={barber.barberId} className="flex items-center gap-3">
                  <span className="text-xs font-extrabold text-ink-400 w-4">{index + 1}</span>
                  <span
                    className="w-8 h-8 rounded-full grid place-items-center text-[10px] font-bold text-white shrink-0"
                    style={{ background: barber.color ?? '#C9A227' }}
                  >
                    {barber.fullName.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate">
                      {lang === 'ar' ? barber.fullNameAr || barber.fullName : barber.fullName}
                    </p>
                    <p className="text-[11px] text-ink-500">
                      {barber.jobs} · {barber.commissionPercent}%
                    </p>
                  </div>
                  <p className="text-sm font-bold tabular-nums text-gold-600 dark:text-gold-400 shrink-0">
                    {money(barber.revenue)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState message={t('commissions.noData')} icon={Scissors} />
          )}
        </Card>
      </div>

      {data.branches?.length > 1 && (
        <Card>
          <SectionHeader title={t('dashboard.branchPerformance')} subtitle={t('common.thisMonth')} />
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('common.branch')}</th>
                  <th className="text-end">{t('reports.totalRevenue')}</th>
                  <th className="hidden sm:table-cell text-end">{t('reports.totalCommission')}</th>
                  <th className="text-end">{t('reports.netProfit')}</th>
                  <th className="hidden md:table-cell text-center">{t('nav.barbers')}</th>
                  <th className="hidden lg:table-cell text-end">{t('reports.revenuePerBarber')}</th>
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
                    <td className="text-end font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {money(branch.netProfit)}
                    </td>
                    <td className="hidden md:table-cell text-center tabular-nums">
                      {formatNumber(branch.barberCount, lang)}
                    </td>
                    <td className="hidden lg:table-cell text-end tabular-nums">
                      {money(branch.revenuePerBarber)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
