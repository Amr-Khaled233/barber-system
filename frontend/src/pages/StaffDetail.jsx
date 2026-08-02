import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Percent, Star, Mail, Phone, CalendarDays, History } from 'lucide-react';

import { useI18n } from '../i18n/index.jsx';
import { useFetch } from '../hooks/useApi.js';
import {
  Card, PageHeader, SectionHeader, Badge, Avatar, EmptyState,
  LoadingBlock, ErrorBlock,
} from '../components/ui.jsx';
import { formatDate, formatDateTime } from '../utils/format.js';

export default function StaffDetail() {
  const { id } = useParams();
  const { t, lang, pick, isRtl } = useI18n();

  const { data, loading, error, reload } = useFetch(`/staff/${id}`);
  const { data: historyData } = useFetch(`/staff/${id}/commission-history`);

  if (loading) return <LoadingBlock rows={6} />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;

  const member = data?.staff;
  if (!member) return <ErrorBlock message={t('errors.notFound')} />;

  const Back = isRtl ? ArrowRight : ArrowLeft;
  const displayName = lang === 'ar' ? member.fullNameAr || member.fullName : member.fullName;
  const history = historyData?.history ?? [];

  return (
    <>
      <Link to="/staff" className="inline-flex items-center gap-1.5 text-sm text-ink-500 hover:text-gold-600 mb-4">
        <Back size={16} />
        {t('staff.title')}
      </Link>

      <PageHeader title={t('staff.profile')} />

      <div className="grid lg:grid-cols-3 gap-4">
        {/* ---------- profile card ---------- */}
        <Card className="lg:col-span-1">
          <div className="flex flex-col items-center text-center">
            <Avatar name={member.fullName} src={member.avatarUrl} size="xl" />
            <h2 className="mt-3 text-lg font-extrabold">{displayName}</h2>
            <p className="text-sm text-ink-500">{t(`roles.${member.role}`)}</p>

            <div className="flex gap-2 mt-3">
              <Badge status={member.status}>
                {t(`staff.status${member.status.charAt(0)}${member.status.slice(1).toLowerCase()}`)}
              </Badge>
              {member.profile?.ratingAvg > 0 && (
                <Badge status="PAID">{member.profile.ratingAvg} ★ ({member.profile.ratingCount})</Badge>
              )}
            </div>
          </div>

          <div className="mt-5 space-y-2.5 text-sm">
            <div className="flex items-center gap-2.5 text-ink-600 dark:text-ink-300">
              <Mail size={15} className="text-ink-400 shrink-0" />
              <span className="truncate" dir="ltr">{member.email}</span>
            </div>
            {member.phone && (
              <div className="flex items-center gap-2.5 text-ink-600 dark:text-ink-300">
                <Phone size={15} className="text-ink-400 shrink-0" />
                <span dir="ltr">{member.phone}</span>
              </div>
            )}
            {member.primaryBranch && (
              <div className="flex items-center gap-2.5 text-ink-600 dark:text-ink-300">
                <CalendarDays size={15} className="text-ink-400 shrink-0" />
                <span>{pick(member.primaryBranch)}</span>
              </div>
            )}
            {member.profile?.hiredAt && (
              <div className="flex items-center gap-2.5 text-ink-600 dark:text-ink-300">
                <CalendarDays size={15} className="text-ink-400 shrink-0" />
                <span>{t('staff.hiredAt')}: {formatDate(member.profile.hiredAt, lang)}</span>
              </div>
            )}
          </div>

          {member.profile && (
            <div className="mt-5 rounded-xl bg-gold-500/10 p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                {t('staff.commissionRate')}
              </p>
              <p className="text-3xl font-extrabold text-gold-600 dark:text-gold-400 mt-1 tabular-nums">
                {member.profile.defaultCommission}%
              </p>
            </div>
          )}

          {member.profile?.bio && (
            <p className="mt-4 text-sm text-ink-600 dark:text-ink-300 leading-relaxed">
              {lang === 'ar' ? member.profile.bioAr || member.profile.bio : member.profile.bio}
            </p>
          )}
        </Card>

        {/* ---------- right column ---------- */}
        <div className="lg:col-span-2 space-y-4">
          {member.profile?.specialties?.length > 0 && (
            <Card>
              <SectionHeader title={t('staff.specialties')} />
              <div className="flex flex-wrap gap-2">
                {member.profile.specialties.map((s) => (
                  <span key={s.id} className="badge bg-ink-100 dark:bg-ink-800 text-ink-700 dark:text-ink-200">
                    {pick(s)}
                  </span>
                ))}
              </div>
            </Card>
          )}

          {data.commissionRules?.length > 0 && (
            <Card>
              <SectionHeader title={t('staff.perService')} subtitle={t('staff.current')} />
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('services.title')}</th>
                      <th className="text-end">{t('staff.commission')}</th>
                      <th className="hidden sm:table-cell">{t('staff.effectiveFrom')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.commissionRules.map((rule) => (
                      <tr key={rule.id}>
                        <td className="font-medium">
                          {rule.service ? pick(rule.service) : t('staff.allServices')}
                        </td>
                        <td className="text-end font-bold tabular-nums text-gold-600 dark:text-gold-400">
                          {rule.percent}%
                        </td>
                        <td className="hidden sm:table-cell text-xs text-ink-500">
                          {formatDate(rule.effectiveFrom, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* ---------- audit trail of rate changes ---------- */}
          <Card>
            <SectionHeader
              title={t('staff.commissionHistory')}
              subtitle={t('confirm.warning')}
            />
            {history.length === 0 ? (
              <EmptyState message={t('common.noData')} icon={History} />
            ) : (
              <div className="relative ps-5">
                <div className="absolute inset-y-0 start-1.5 w-px bg-ink-200 dark:bg-ink-700" />
                {history.map((entry) => (
                  <div key={entry.id} className="relative pb-5 last:pb-0">
                    <span
                      className={`absolute -start-[14px] top-1 w-3 h-3 rounded-full ring-4
                                  ring-white dark:ring-ink-900 ${
                                    entry.isActive ? 'bg-gold-500' : 'bg-ink-300 dark:bg-ink-600'
                                  }`}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-extrabold tabular-nums">{entry.percent}%</span>
                      <span className="badge bg-ink-100 dark:bg-ink-800 text-ink-600 dark:text-ink-300">
                        {entry.service ? pick(entry.service) : t('staff.allServices')}
                      </span>
                      {entry.isActive && (
                        <Badge status="ACTIVE">{t('staff.current')}</Badge>
                      )}
                    </div>
                    <p className="text-xs text-ink-500 mt-1">
                      {formatDate(entry.effectiveFrom, lang)}
                      {entry.effectiveTo && ` → ${formatDate(entry.effectiveTo, lang)}`}
                      {entry.createdBy && ` · ${t('staff.changedBy')} ${
                        lang === 'ar'
                          ? entry.createdBy.fullNameAr || entry.createdBy.fullName
                          : entry.createdBy.fullName
                      }`}
                    </p>
                    {entry.note && (
                      <p className="text-xs text-ink-600 dark:text-ink-400 mt-1 italic">{entry.note}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
