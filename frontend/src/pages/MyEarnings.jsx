import { useState } from 'react';
import { Wallet, TrendingUp, Percent, Star, Scissors, CalendarDays } from 'lucide-react';

import { useI18n } from '../i18n/index.jsx';
import { useFetch } from '../hooks/useApi.js';
import {
  Card, PageHeader, SectionHeader, EmptyState, LoadingBlock,
  ErrorBlock, DateRangeFilter,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { RevenueAreaChart } from '../components/charts.jsx';
import { formatMoney, formatNumber, formatDate } from '../utils/format.js';

export default function MyEarnings() {
  const { t, lang } = useI18n();
  const [range, setRange] = useState({ preset: 'month', from: '', to: '' });

  const { data, loading, error, reload } = useFetch('/reports/my-earnings', {
    params: {
      ...(range.preset ? { preset: range.preset } : {}),
      ...(range.from ? { from: range.from } : {}),
      ...(range.to ? { to: range.to } : {}),
    },
  });

  const money = (v) => formatMoney(v, lang);

  return (
    <>
      <PageHeader title={t('earnings.title')} subtitle={t('earnings.subtitle')} />

      <Card className="mb-4 !p-3">
        <DateRangeFilter value={range} onChange={setRange} />
      </Card>

      {loading ? (
        <LoadingBlock rows={5} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
            <StatCard label={t('earnings.earned')} value={money(data.earnings)} icon={Wallet} accent="gold" />
            <StatCard label={t('earnings.generated')} value={money(data.revenue)} icon={TrendingUp} accent="emerald" />
            <StatCard label={t('earnings.currentRate')} value={`${data.currentCommission}%`} icon={Percent} accent="violet" />
            <StatCard
              label={t('dashboard.myRating')}
              value={data.rating ? `${data.rating} ★` : '—'}
              hint={`${data.reviewCount} ${t('reviews.title')}`}
              icon={Star}
              accent="amber"
            />
          </div>

          <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-4">
            <StatCard label={t('dashboard.servicesSold')} value={formatNumber(data.servicesSold, lang)} icon={Scissors} accent="sky" />
            <StatCard label={t('nav.appointments')} value={formatNumber(data.appointments, lang)} icon={CalendarDays} accent="sky" />
            <StatCard label={t('reports.completedJobs')} value={formatNumber(data.completed, lang)} accent="emerald" />
          </div>

          <Card className="mb-4">
            <SectionHeader title={t('dashboard.revenueTrend')} />
            {data.series?.length ? (
              <RevenueAreaChart
                data={data.series}
                series={[
                  { key: 'earnings', label: t('earnings.earned') },
                  { key: 'revenue', label: t('earnings.generated') },
                ]}
                height={300}
                formatter={money}
              />
            ) : (
              <EmptyState message={t('earnings.noEarnings')} icon={Wallet} />
            )}
          </Card>

          <Card className="!p-0 overflow-hidden">
            <div className="p-4 pb-0">
              <SectionHeader title={t('earnings.recentWork')} />
            </div>

            {data.recentItems?.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('earnings.service')}</th>
                      <th className="hidden sm:table-cell">{t('invoices.invoiceNumber')}</th>
                      <th className="hidden md:table-cell">{t('common.date')}</th>
                      <th className="text-end">{t('invoices.total')}</th>
                      <th className="text-end">{t('earnings.yourCut')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentItems.map((item, index) => (
                      <tr key={`${item.invoiceNumber}-${index}`}>
                        <td className="text-sm font-medium">
                          {lang === 'ar' ? item.nameAr || item.name : item.name}
                        </td>
                        <td className="hidden sm:table-cell text-xs text-ink-500" dir="ltr">
                          {item.invoiceNumber}
                        </td>
                        <td className="hidden md:table-cell text-xs text-ink-500">
                          {formatDate(item.paidAt, lang)}
                        </td>
                        <td className="text-end tabular-nums">{money(item.lineTotal)}</td>
                        <td className="text-end font-bold tabular-nums text-gold-600 dark:text-gold-400">
                          {money(item.commissionAmount)}
                          <span className="text-[10px] text-ink-400 ms-1">({item.commissionPercent}%)</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState message={t('earnings.noEarnings')} icon={Wallet} />
            )}
          </Card>
        </>
      )}
    </>
  );
}
