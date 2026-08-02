import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wallet, TrendingUp, CalendarDays, Users, Building2, Receipt,
  UserPlus, Star, Percent, Scissors, LogIn, LogOut, Clock,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { Card, SectionHeader, PageHeader, Badge, Avatar, EmptyState, LoadingBlock, ErrorBlock, Toast, useToast } from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { RevenueAreaChart, ComparisonBarChart } from '../components/charts.jsx';
import { formatMoney, formatNumber, formatTime, formatDate } from '../utils/format.js';

export default function Dashboard() {
  const { user, isSuperAdmin } = useAuth();
  const { t, lang, pick } = useI18n();
  const { data, loading, error, reload } = useFetch('/dashboard');
  const { post } = useMutation();
  const { toast, showToast, dismissToast } = useToast();
  const [busy, setBusy] = useState(false);

  const money = (v) => formatMoney(v, lang);

  const doAttendance = async (action) => {
    setBusy(true);
    try {
      await post(`/schedule/attendance/${action}`);
      showToast(t('common.saved'));
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <>
        <div className="skeleton h-10 w-64 mb-6" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-6">
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-28" />)}
        </div>
        <LoadingBlock rows={4} />
      </>
    );
  }

  if (error) return <ErrorBlock message={error} onRetry={reload} />;

  const stats = data?.stats ?? {};
  const displayName = lang === 'ar' ? user?.fullNameAr || user?.fullName : user?.fullName;

  // ============================================================ BARBER
  if (data?.role === 'BARBER') {
    const attendance = data.attendanceToday;

    return (
      <>
        <PageHeader
          title={t('dashboard.greeting', { name: displayName?.split(' ')[0] ?? '' })}
          subtitle={t('dashboard.overview')}
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          <StatCard label={t('dashboard.myEarnings')} value={money(stats.monthEarnings)} icon={Wallet} accent="gold" />
          <StatCard label={t('dashboard.myCommission')} value={`${stats.commissionPercent}%`} icon={Percent} accent="violet" />
          <StatCard label={t('dashboard.todayAppointments')} value={formatNumber(stats.todayAppointments, lang)} icon={CalendarDays} accent="sky" />
          <StatCard
            label={t('dashboard.myRating')}
            value={stats.rating ? `${stats.rating} ★` : '—'}
            hint={`${stats.reviewCount ?? 0} ${t('reviews.title')}`}
            icon={Star}
            accent="amber"
          />
        </div>

        {/* ---------- attendance widget ---------- */}
        <Card className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-gold-500/12 text-gold-600 dark:text-gold-400 grid place-items-center">
                <Clock size={20} />
              </div>
              <div>
                <p className="font-bold text-sm">{t('dashboard.attendanceToday')}</p>
                <p className="text-xs text-ink-500 dark:text-ink-400">
                  {!attendance?.checkIn
                    ? t('dashboard.notCheckedIn')
                    : attendance.checkOut
                      ? t('dashboard.checkedOutAt', { time: formatTime(attendance.checkOut) })
                      : t('dashboard.checkedInAt', { time: formatTime(attendance.checkIn) })}
                </p>
              </div>
              {attendance?.status && <Badge status={attendance.status}>{t(`schedule.status${attendance.status}`)}</Badge>}
            </div>

            <div className="flex gap-2">
              <button
                className="btn-primary btn-sm"
                disabled={busy || Boolean(attendance?.checkIn)}
                onClick={() => doAttendance('check-in')}
              >
                <LogIn size={15} />
                {t('dashboard.checkIn')}
              </button>
              <button
                className="btn-secondary btn-sm"
                disabled={busy || !attendance?.checkIn || Boolean(attendance?.checkOut)}
                onClick={() => doAttendance('check-out')}
              >
                <LogOut size={15} />
                {t('dashboard.checkOut')}
              </button>
            </div>
          </div>
        </Card>

        <div className="grid lg:grid-cols-3 gap-4">
          <Card className="lg:col-span-2">
            <SectionHeader title={t('dashboard.revenueTrend')} />
            {data.series?.length ? (
              <RevenueAreaChart
                data={data.series}
                series={[
                  { key: 'earnings', label: t('earnings.earned') },
                  { key: 'revenue', label: t('earnings.generated') },
                ]}
                formatter={money}
              />
            ) : (
              <EmptyState message={t('earnings.noEarnings')} />
            )}
          </Card>

          <Card>
            <SectionHeader
              title={t('dashboard.upcomingAppointments')}
              action={
                <Link to="/appointments" className="text-xs font-semibold text-gold-600 dark:text-gold-400">
                  {t('common.view')}
                </Link>
              }
            />
            {data.upcoming?.length ? (
              <div className="space-y-2.5">
                {data.upcoming.map((appt) => (
                  <div key={appt.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-ink-50 dark:bg-ink-800/50">
                    <div className="text-center shrink-0 w-12">
                      <p className="text-sm font-extrabold text-gold-600 dark:text-gold-400">
                        {formatTime(appt.startAt)}
                      </p>
                      <p className="text-[10px] text-ink-500">{formatDate(appt.startAt, lang, 'DD MMM')}</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">{appt.customer?.fullName}</p>
                      <p className="text-xs text-ink-500 truncate">
                        {appt.services?.map((s) => pick(s.service ?? s)).join(' · ')}
                      </p>
                    </div>
                    <Badge status={appt.status}>{t(`appointments.status${appt.status}`)}</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState message={t('dashboard.noUpcoming')} icon={CalendarDays} />
            )}
          </Card>
        </div>

        <Toast {...toast} onDismiss={dismissToast} />
      </>
    );
  }

  // ======================================================= SUPER ADMIN
  if (data?.role === 'SUPER_ADMIN') {
    return (
      <>
        <PageHeader
          title={t('dashboard.greeting', { name: displayName?.split(' ')[0] ?? '' })}
          subtitle={t('dashboard.overview')}
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          <StatCard label={t('dashboard.monthRevenue')} value={money(stats.revenue)} icon={TrendingUp} accent="gold" />
          <StatCard label={t('dashboard.netProfit')} value={money(stats.netProfit)} icon={Wallet} accent="emerald" />
          <StatCard label={t('dashboard.activeBranches')} value={formatNumber(stats.activeBranches, lang)} icon={Building2} accent="sky" />
          <StatCard label={t('dashboard.totalStaff')} value={formatNumber(stats.totalStaff, lang)} icon={Users} accent="violet" />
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
            <SectionHeader title={t('dashboard.branchPerformance')} />
            <ComparisonBarChart
              data={(data.branches ?? []).map((b) => ({ ...b, name: pick(b) }))}
              series={[{ key: 'revenue', label: t('reports.totalRevenue') }]}
              layout="vertical"
              height={260}
              formatter={money}
            />
          </Card>
        </div>

        <Card>
          <SectionHeader
            title={t('reports.comparison')}
            action={
              <Link to="/reports" className="btn-secondary btn-sm">
                {t('reports.title')}
              </Link>
            }
          />
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('common.branch')}</th>
                  <th className="text-end">{t('reports.totalRevenue')}</th>
                  <th className="text-end">{t('reports.totalCommission')}</th>
                  <th className="text-end">{t('reports.netProfit')}</th>
                  <th className="text-end">{t('reports.invoiceCount')}</th>
                  <th className="text-end">{t('branches.employees')}</th>
                  <th className="text-end">{t('reviews.rating')}</th>
                </tr>
              </thead>
              <tbody>
                {(data.branches ?? []).map((branch) => (
                  <tr key={branch.branchId}>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-8 rounded-full bg-gold-500" />
                        <div>
                          <p className="font-semibold">{pick(branch)}</p>
                          <p className="text-[10px] text-ink-500">{branch.code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="text-end font-semibold tabular-nums">{money(branch.revenue)}</td>
                    <td className="text-end tabular-nums text-ink-500">{money(branch.commission)}</td>
                    <td className="text-end font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {money(branch.netProfit)}
                    </td>
                    <td className="text-end tabular-nums">{formatNumber(branch.invoiceCount, lang)}</td>
                    <td className="text-end tabular-nums">{formatNumber(branch.staffCount, lang)}</td>
                    <td className="text-end tabular-nums">{branch.rating ? `${branch.rating} ★` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </>
    );
  }

  // ============================================ MANAGER / RECEPTIONIST
  return (
    <>
      <PageHeader
        title={t('dashboard.greeting', { name: displayName?.split(' ')[0] ?? '' })}
        subtitle={t('dashboard.overview')}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label={t('dashboard.todayRevenue')} value={money(stats.todayRevenue)} hint={`${stats.todayInvoices ?? 0} ${t('dashboard.invoices')}`} icon={Receipt} accent="gold" />
        <StatCard label={t('dashboard.todayAppointments')} value={formatNumber(stats.todayAppointments, lang)} icon={CalendarDays} accent="sky" />
        <StatCard label={t('dashboard.staffCount')} value={formatNumber(stats.staffCount, lang)} icon={Users} accent="violet" />
        {stats.pendingRequests > 0 ? (
          <Link to="/join-requests">
            <StatCard label={t('dashboard.pendingRequests')} value={formatNumber(stats.pendingRequests, lang)} icon={UserPlus} accent="rose" />
          </Link>
        ) : (
          <StatCard label={t('dashboard.monthRevenue')} value={money(stats.revenue)} icon={TrendingUp} accent="emerald" />
        )}
      </div>

      {data.series?.length > 0 && (
        <div className="grid lg:grid-cols-3 gap-4 mb-5">
          <Card className="lg:col-span-2">
            <SectionHeader title={t('dashboard.revenueTrend')} subtitle={t('common.thisMonth')} />
            <RevenueAreaChart
              data={data.series}
              series={[
                { key: 'revenue', label: t('reports.totalRevenue') },
                { key: 'commission', label: t('reports.totalCommission') },
              ]}
              formatter={money}
            />
          </Card>

          <Card>
            <SectionHeader title={t('dashboard.topBarbers')} />
            {data.barbers?.length ? (
              <div className="space-y-3">
                {data.barbers.map((barber, index) => (
                  <div key={barber.barberId} className="flex items-center gap-3">
                    <span className="text-xs font-extrabold text-ink-400 w-4">{index + 1}</span>
                    <Avatar name={barber.fullName} src={barber.avatarUrl} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">
                        {lang === 'ar' ? barber.fullNameAr || barber.fullName : barber.fullName}
                      </p>
                      <p className="text-[11px] text-ink-500">
                        {barber.appointments} {t('nav.appointments')} · {barber.commissionPercent}%
                      </p>
                    </div>
                    <p className="text-sm font-bold tabular-nums text-gold-600 dark:text-gold-400 shrink-0">
                      {money(barber.revenue)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState message={t('staff.noStaff')} icon={Scissors} />
            )}
          </Card>
        </div>
      )}

      <Card>
        <SectionHeader
          title={t('dashboard.upcomingAppointments')}
          action={
            <Link to="/appointments" className="btn-secondary btn-sm">
              {t('nav.appointments')}
            </Link>
          }
        />
        {data.upcoming?.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('common.time')}</th>
                  <th>{t('appointments.customer')}</th>
                  <th>{t('appointments.barber')}</th>
                  <th className="hidden sm:table-cell">{t('appointments.services')}</th>
                  <th>{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {data.upcoming.map((appt) => (
                  <tr key={appt.id}>
                    <td className="whitespace-nowrap">
                      <p className="font-bold text-gold-600 dark:text-gold-400">{formatTime(appt.startAt)}</p>
                      <p className="text-[10px] text-ink-500">{formatDate(appt.startAt, lang, 'DD MMM')}</p>
                    </td>
                    <td>
                      <p className="font-semibold">{appt.customer?.fullName}</p>
                      <p className="text-[11px] text-ink-500" dir="ltr">{appt.customer?.phone}</p>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <Avatar name={appt.barber?.fullName} src={appt.barber?.avatarUrl} size="xs" />
                        <span className="text-sm truncate">
                          {lang === 'ar' ? appt.barber?.fullNameAr || appt.barber?.fullName : appt.barber?.fullName}
                        </span>
                      </div>
                    </td>
                    <td className="hidden sm:table-cell text-xs text-ink-500">
                      {appt.services?.map((s) => pick(s.service ?? s)).join(' · ')}
                    </td>
                    <td>
                      <Badge status={appt.status}>{t(`appointments.status${appt.status}`)}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState message={t('dashboard.noUpcoming')} icon={CalendarDays} />
        )}
      </Card>
    </>
  );
}
