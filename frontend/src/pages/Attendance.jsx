import { useState, useRef, useEffect } from 'react';
import { CalendarCheck, ChevronLeft, ChevronRight, Check } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, EmptyState, LoadingBlock, ErrorBlock,
  DateRangeFilter, Toast, useToast,
} from '../components/ui.jsx';
import { dayjs, avatarColor, initials, formatDate } from '../utils/format.js';

const STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'OFF'];

/**
 * A day sheet the owner fills in by hand: who came, and at what time. Barbers
 * have no accounts, so nothing here is self-reported.
 */
export default function Attendance() {
  const { can } = useAuth();
  const { t, lang } = useI18n();
  const { post } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [tab, setTab] = useState('day');
  const [date, setDate] = useState(dayjs().format('YYYY-MM-DD'));
  const [range, setRange] = useState({ preset: 'month', from: '', to: '' });

  const day = useFetch('/attendance', { params: { date } });
  const summary = useFetch('/attendance/summary', {
    params: {
      from: range.from || dayjs().startOf('month').format('YYYY-MM-DD'),
      to: range.to || dayjs().format('YYYY-MM-DD'),
    },
  });

  const roster = day.data?.roster ?? [];
  const canEdit = can(P.ATTENDANCE_MANAGE);

  const displayName = (b) => (lang === 'ar' ? b.fullNameAr || b.fullName : b.fullName);

  /**
   * What the user has typed but not yet committed, keyed by barber.
   *
   * The text fields are uncontrolled by the server on purpose. Reading their
   * value straight off `roster` meant every keystroke had to make a round trip
   * before the character appeared, and the reply would arrive and overwrite
   * whatever had been typed in the meantime — the field fought back as you
   * used it. Now typing only touches this draft, and the server hears about it
   * once, when you leave the field.
   */
  const [drafts, setDrafts] = useState({});
  const [pending, setPending] = useState(null);

  // The summary is a different tab, so refresh it when it comes into view
  // rather than after every edit.
  const summaryStale = useRef(false);

  const draftOf = (row, field) => drafts[row.barberId]?.[field] ?? row[field] ?? '';

  const setDraft = (barberId, field, value) =>
    setDrafts((prev) => ({ ...prev, [barberId]: { ...prev[barberId], [field]: value } }));

  const clearDraft = (barberId) =>
    setDrafts((prev) => {
      const { [barberId]: _dropped, ...rest } = prev;
      return rest;
    });

  /** Patch the one row in place — a full refetch would rebuild the table. */
  const applyRecord = (barberId, record) =>
    day.setData((prev) =>
      prev
        ? {
            ...prev,
            roster: prev.roster.map((r) =>
              r.barberId === barberId
                ? {
                    ...r,
                    status: record.status,
                    checkIn: record.checkIn,
                    checkOut: record.checkOut,
                    minutesLate: record.minutesLate,
                    note: record.note,
                    recordedBy: record.recordedBy,
                  }
                : r,
            ),
          }
        : prev,
    );

  const save = async (barberId, patch) => {
    const current = roster.find((r) => r.barberId === barberId);
    const draft = drafts[barberId] ?? {};
    const status = patch.status ?? current.status ?? 'PRESENT';

    // Whatever is on screen right now — the draft where one exists, the saved
    // value otherwise — plus this change on top.
    const value = (field) => {
      if (patch[field] !== undefined) return patch[field];
      if (draft[field] !== undefined) return draft[field];
      return current[field];
    };

    /**
     * Whether to pin the delay to a number or let the server work it out.
     *
     * A figure the user typed always goes up. A figure already on the record
     * is kept too, so editing the check-out doesn't silently discard it — but
     * not when the check-in itself is being changed, because the whole point
     * of a new arrival time is a new delay.
     */
    const typedLate = patch.minutesLate ?? draft.minutesLate;
    const minutesLate =
      typedLate !== undefined ? typedLate
      : patch.checkIn !== undefined || draft.checkIn !== undefined ? undefined
      : current.minutesLate;

    setPending(barberId);
    try {
      const { record } = await post('/attendance', {
        barberId,
        workDate: date,
        status,
        checkIn: value('checkIn') || null,
        checkOut: value('checkOut') || null,
        // Leaving this out lets the server work the delay out from the
        // check-in; an explicit number overrides it.
        ...(status === 'LATE' && minutesLate !== undefined && minutesLate !== null
          ? { minutesLate: minutesLate === '' ? null : Number(minutesLate) }
          : {}),
      });
      applyRecord(barberId, record);
      clearDraft(barberId);
      summaryStale.current = true;
    } catch (err) {
      clearDraft(barberId); // put the saved values back on screen
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    } finally {
      setPending(null);
    }
  };

  /** Only send it if the field actually changed. */
  const commit = (row, field) => {
    const typed = drafts[row.barberId]?.[field];
    if (typed === undefined) return;

    // Compare as text: the number field hands back "90" for a stored 90.
    const saved = row[field] == null ? '' : String(row[field]);
    if (String(typed) === saved) {
      clearDraft(row.barberId);
      return;
    }
    save(row.barberId, { [field]: typed });
  };

  // A half-typed value belongs to the day it was typed on.
  useEffect(() => setDrafts({}), [date]);

  const openTab = (key) => {
    if (key === 'summary' && summaryStale.current) {
      summaryStale.current = false;
      summary.reload();
    }
    setTab(key);
  };

  const Prev = lang === 'ar' ? ChevronRight : ChevronLeft;
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight;

  return (
    <>
      <PageHeader title={t('attendance.title')} subtitle={t('attendance.subtitle')} />

      <div className="flex gap-1 mb-4 p-1 rounded-xl bg-ink-100 dark:bg-ink-800/60 w-fit">
        {[
          { key: 'day', label: t('attendance.tabDay') },
          { key: 'summary', label: t('attendance.tabSummary') },
        ].map((item) => (
          <button
            key={item.key}
            onClick={() => openTab(item.key)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              tab === item.key
                ? 'bg-white dark:bg-ink-900 shadow-sm'
                : 'text-ink-500 hover:text-ink-700 dark:hover:text-ink-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ============================================================ DAY */}
      {tab === 'day' && (
        <>
          <Card className="mb-4 !p-3">
            <div className="flex items-center justify-between gap-3">
              <button
                className="btn-secondary btn-sm"
                onClick={() => setDate(dayjs(date).subtract(1, 'day').format('YYYY-MM-DD'))}
              >
                <Prev size={16} />
              </button>

              <div className="flex items-center gap-3 flex-wrap justify-center">
                <input
                  type="date"
                  className="input !w-auto !py-2"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
                <button
                  className="btn-ghost btn-sm"
                  onClick={() => setDate(dayjs().format('YYYY-MM-DD'))}
                >
                  {t('common.today')}
                </button>
              </div>

              <button
                className="btn-secondary btn-sm"
                disabled={date >= dayjs().format('YYYY-MM-DD')}
                onClick={() => setDate(dayjs(date).add(1, 'day').format('YYYY-MM-DD'))}
              >
                <Next size={16} />
              </button>
            </div>
          </Card>

          {/* Only the first load gets a skeleton. Swapping the table out for
              one on every background refresh is what made the screen look
              like it was reloading under you. */}
          {day.loading && !day.data ? (
            <LoadingBlock rows={4} />
          ) : day.error ? (
            <ErrorBlock message={day.error} onRetry={day.reload} />
          ) : roster.length === 0 ? (
            <Card>
              <EmptyState message={t('attendance.noBarbers')} icon={CalendarCheck} />
            </Card>
          ) : (
            <Card className="!p-0 overflow-hidden">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('attendance.barber')}</th>
                      <th>{t('common.status')}</th>
                      <th>{t('attendance.checkIn')}</th>
                      <th>{t('attendance.checkOut')}</th>
                      <th>{t('attendance.lateByShort')}</th>
                      <th>{t('attendance.recordedBy')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((row) => {
                      const off = row.status === 'ABSENT' || row.status === 'OFF';
                      return (
                        <tr key={row.barberId}>
                          <td>
                            <div className="flex items-center gap-3">
                              <span
                                className={`w-9 h-9 rounded-full grid place-items-center text-xs
                                            font-bold text-white shrink-0 ${avatarColor(row.fullName)}`}
                              >
                                {initials(row.fullName)}
                              </span>
                              <div>
                                <p className="font-semibold">{displayName(row)}</p>
                                {row.phone && (
                                  <p className="text-[11px] text-ink-500" dir="ltr">{row.phone}</p>
                                )}
                              </div>
                            </div>
                          </td>

                          <td>
                            {canEdit ? (
                              <div className="flex gap-1">
                                {STATUSES.map((status) => (
                                  <button
                                    key={status}
                                    disabled={pending === row.barberId}
                                    onClick={() => save(row.barberId, { status })}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                                      row.status === status
                                        ? 'border-gold-500 bg-gold-50 dark:bg-gold-500/10 text-gold-700 dark:text-gold-400'
                                        : 'border-ink-200 dark:border-ink-700 text-ink-500 hover:border-ink-300'
                                    }`}
                                  >
                                    {row.status === status && <Check size={11} className="inline me-1" />}
                                    {t(`attendance.status${status}`)}
                                  </button>
                                ))}
                              </div>
                            ) : row.status ? (
                              <Badge status={row.status}>{t(`attendance.status${row.status}`)}</Badge>
                            ) : (
                              <span className="text-ink-400 text-sm">{t('attendance.notRecorded')}</span>
                            )}
                          </td>

                          <td>
                            {canEdit ? (
                              <input
                                type="time"
                                className="input !w-32 !py-1.5 text-sm"
                                disabled={off}
                                value={draftOf(row, 'checkIn')}
                                onChange={(e) => setDraft(row.barberId, 'checkIn', e.target.value)}
                                onBlur={() => commit(row, 'checkIn')}
                              />
                            ) : (
                              <span className="tabular-nums" dir="ltr">{row.checkIn ?? '—'}</span>
                            )}
                          </td>

                          <td>
                            {canEdit ? (
                              <input
                                type="time"
                                className="input !w-32 !py-1.5 text-sm"
                                disabled={off}
                                value={draftOf(row, 'checkOut')}
                                onChange={(e) => setDraft(row.barberId, 'checkOut', e.target.value)}
                                onBlur={() => commit(row, 'checkOut')}
                              />
                            ) : (
                              <span className="tabular-nums" dir="ltr">{row.checkOut ?? '—'}</span>
                            )}
                          </td>

                          <td>
                            {row.status === 'LATE' ? (
                              canEdit ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    max={1440}
                                    className="input !w-20 !py-1.5 text-sm tabular-nums"
                                    value={draftOf(row, 'minutesLate')}
                                    placeholder={row.opensAt ? '—' : ''}
                                    onChange={(e) =>
                                      setDraft(row.barberId, 'minutesLate', e.target.value)
                                    }
                                    onBlur={() => commit(row, 'minutesLate')}
                                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                                  />
                                  <span className="text-[11px] text-ink-500">{t('attendance.minutes')}</span>
                                </div>
                              ) : (
                                <span className="tabular-nums">
                                  {row.minutesLate ?? 0} {t('attendance.minutes')}
                                </span>
                              )
                            ) : (
                              <span className="text-ink-400">—</span>
                            )}
                          </td>

                          <td className="text-xs text-ink-500">{row.recordedBy ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* ======================================================== SUMMARY */}
      {tab === 'summary' && (
        <>
          <Card className="mb-4 !p-3">
            <DateRangeFilter value={range} onChange={setRange} />
          </Card>

          {summary.loading ? (
            <LoadingBlock rows={4} />
          ) : summary.error ? (
            <ErrorBlock message={summary.error} onRetry={summary.reload} />
          ) : (
            <Card className="!p-0 overflow-hidden">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('attendance.barber')}</th>
                      <th>{t('attendance.daysRecorded')}</th>
                      <th>{t('attendance.statusPRESENT')}</th>
                      <th>{t('attendance.statusLATE')}</th>
                      <th>{t('attendance.statusABSENT')}</th>
                      <th>{t('attendance.statusOFF')}</th>
                      <th>{t('attendance.totalLate')}</th>
                      <th>{t('attendance.avgLate')}</th>
                      <th>{t('attendance.rate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(summary.data?.barbers ?? []).map((row) => (
                      <tr key={row.barberId}>
                        <td>
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-8 h-8 rounded-full grid place-items-center text-[10px]
                                          font-bold text-white shrink-0 ${avatarColor(row.fullName)}`}
                            >
                              {initials(row.fullName)}
                            </span>
                            <span className="font-semibold">{displayName(row)}</span>
                          </div>
                        </td>
                        <td className="tabular-nums">{row.daysRecorded}</td>
                        <td className="tabular-nums text-emerald-600 dark:text-emerald-400">{row.present}</td>
                        <td className="tabular-nums text-amber-600 dark:text-amber-400">{row.late}</td>
                        <td className="tabular-nums text-red-600 dark:text-red-400">{row.absent}</td>
                        <td className="tabular-nums text-ink-500">{row.off}</td>
                        <td className="tabular-nums">
                          {row.totalLateMinutes
                            ? `${row.totalLateMinutes} ${t('attendance.minutes')}`
                            : '—'}
                        </td>
                        <td className="tabular-nums">
                          {row.averageLateMinutes
                            ? `${row.averageLateMinutes} ${t('attendance.minutes')}`
                            : '—'}
                        </td>
                        <td>
                          <div className="inline-flex items-center gap-2">
                            <div className="w-16 h-1.5 rounded-full bg-ink-200 dark:bg-ink-700 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gold-500"
                                style={{ width: `${row.attendanceRate}%` }}
                              />
                            </div>
                            <span className="text-xs font-bold tabular-nums">{row.attendanceRate}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {summary.data?.range && (
                <p className="px-4 py-3 text-xs text-ink-500 border-t border-ink-100 dark:border-ink-800">
                  {formatDate(summary.data.range.from, lang)} — {formatDate(summary.data.range.to, lang)}
                  {' · '}
                  {t('attendance.rateHint')}
                </p>
              )}
            </Card>
          )}
        </>
      )}

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
