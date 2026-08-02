import { useState } from 'react';
import { CalendarClock, Plus, Trash2, LogIn, LogOut, Clock } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, EmptyState, LoadingBlock,
  ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { dayjs, formatDate, formatTime } from '../utils/format.js';

const DAYS = [0, 1, 2, 3, 4, 5, 6];

export default function Schedule() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang } = useI18n();
  const { post, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [tab, setTab] = useState('shifts');
  const [range, setRange] = useState({
    from: dayjs().subtract(14, 'day').format('YYYY-MM-DD'),
    to: dayjs().format('YYYY-MM-DD'),
  });

  const { data: shiftData, loading: shiftLoading, error: shiftError, reload: reloadShifts } =
    useFetch('/schedule/shifts');
  const { data: attendanceData, loading: attLoading, error: attError, reload: reloadAttendance } =
    useFetch('/schedule/attendance', { params: range });
  const { data: myAttendance, reload: reloadMine } = useFetch('/schedule/attendance/me/today', {
    enabled: can(P.ATTENDANCE_SELF),
  });
  const { data: staffData } = useFetch('/staff', { params: { pageSize: 100 } });

  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ userId: '', dayOfWeek: 0, startTime: '11:00', endTime: '21:00' });

  const shifts = shiftData?.shifts ?? [];
  const attendance = attendanceData?.attendance ?? [];
  const staff = (staffData?.items ?? []).filter((s) => s.status === 'ACTIVE');
  const todayRecord = myAttendance?.attendance;

  // Shifts grouped per employee makes the weekly rota readable at a glance.
  const byEmployee = shifts.reduce((acc, shift) => {
    (acc[shift.userId] ??= { user: shift.user, days: {} }).days[shift.dayOfWeek] = shift;
    return acc;
  }, {});

  const saveShift = async (e) => {
    e.preventDefault();
    try {
      await post('/schedule/shifts', {
        ...form,
        dayOfWeek: Number(form.dayOfWeek),
        branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id,
      });
      showToast(t('common.saved'));
      setModal(false);
      reloadShifts();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const deleteShift = async (shift) => {
    try {
      await del(`/schedule/shifts/${shift.id}`);
      showToast(t('common.saved'));
      reloadShifts();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doAttendance = async (action) => {
    try {
      await post(`/schedule/attendance/${action}`);
      showToast(t('common.saved'));
      reloadMine();
      reloadAttendance();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('schedule.title')} subtitle={t('schedule.subtitle')}>
        {can(P.SHIFT_MANAGE) && tab === 'shifts' && (
          <button className="btn-primary" onClick={() => setModal(true)}>
            <Plus size={17} />
            {t('schedule.addShift')}
          </button>
        )}
      </PageHeader>

      {/* ---------- personal check-in strip ---------- */}
      {can(P.ATTENDANCE_SELF) && (
        <Card className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gold-500/12 text-gold-600 dark:text-gold-400 grid place-items-center">
                <Clock size={18} />
              </div>
              <div>
                <p className="font-bold text-sm">{t('dashboard.attendanceToday')}</p>
                <p className="text-xs text-ink-500">
                  {!todayRecord?.checkIn
                    ? t('dashboard.notCheckedIn')
                    : todayRecord.checkOut
                      ? t('dashboard.checkedOutAt', { time: formatTime(todayRecord.checkOut) })
                      : t('dashboard.checkedInAt', { time: formatTime(todayRecord.checkIn) })}
                </p>
              </div>
              {todayRecord?.status && (
                <Badge status={todayRecord.status}>{t(`schedule.status${todayRecord.status}`)}</Badge>
              )}
            </div>
            <div className="flex gap-2">
              <button
                className="btn-primary btn-sm"
                disabled={Boolean(todayRecord?.checkIn)}
                onClick={() => doAttendance('check-in')}
              >
                <LogIn size={15} />
                {t('schedule.checkIn')}
              </button>
              <button
                className="btn-secondary btn-sm"
                disabled={!todayRecord?.checkIn || Boolean(todayRecord?.checkOut)}
                onClick={() => doAttendance('check-out')}
              >
                <LogOut size={15} />
                {t('schedule.checkOut')}
              </button>
            </div>
          </div>
        </Card>
      )}

      {/* ---------- tabs ---------- */}
      <div className="flex gap-1 mb-4 p-1 rounded-xl bg-ink-100 dark:bg-ink-800/60 w-fit">
        {['shifts', 'attendance'].map((key) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
              tab === key
                ? 'bg-white dark:bg-ink-900 shadow-sm'
                : 'text-ink-500 hover:text-ink-700 dark:hover:text-ink-200'
            }`}
          >
            {t(`schedule.${key}`)}
          </button>
        ))}
      </div>

      {/* =========================================================== SHIFTS */}
      {tab === 'shifts' &&
        (shiftLoading ? (
          <LoadingBlock rows={4} />
        ) : shiftError ? (
          <ErrorBlock message={shiftError} onRetry={reloadShifts} />
        ) : Object.keys(byEmployee).length === 0 ? (
          <Card><EmptyState message={t('schedule.noShifts')} icon={CalendarClock} /></Card>
        ) : (
          <Card className="!p-0 overflow-hidden">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('schedule.employee')}</th>
                    {DAYS.map((day) => (
                      <th key={day} className="text-center">{t(`schedule.days.${day}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(byEmployee).map(([userId, entry]) => (
                    <tr key={userId}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <Avatar name={entry.user?.fullName} src={entry.user?.avatarUrl} size="xs" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">
                              {lang === 'ar'
                                ? entry.user?.fullNameAr || entry.user?.fullName
                                : entry.user?.fullName}
                            </p>
                            <p className="text-[10px] text-ink-500">{t(`roles.${entry.user?.role}`)}</p>
                          </div>
                        </div>
                      </td>
                      {DAYS.map((day) => {
                        const shift = entry.days[day];
                        return (
                          <td key={day} className="text-center">
                            {shift ? (
                              <div className="group inline-flex flex-col items-center">
                                <span className="badge bg-gold-500/12 text-gold-700 dark:text-gold-400 text-[10px]" dir="ltr">
                                  {shift.startTime}–{shift.endTime}
                                </span>
                                {can(P.SHIFT_MANAGE) && (
                                  <button
                                    className="opacity-0 group-hover:opacity-100 text-red-500 mt-0.5 transition-opacity"
                                    onClick={() => deleteShift(shift)}
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-ink-300 dark:text-ink-700">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}

      {/* ======================================================= ATTENDANCE */}
      {tab === 'attendance' && (
        <>
          <Card className="mb-4 !p-3">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="label !mb-1">{t('common.from')}</label>
                <input
                  type="date"
                  className="input !py-2 text-xs"
                  value={range.from}
                  onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                />
              </div>
              <div>
                <label className="label !mb-1">{t('common.to')}</label>
                <input
                  type="date"
                  className="input !py-2 text-xs"
                  value={range.to}
                  onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                />
              </div>
            </div>
          </Card>

          {attLoading ? (
            <LoadingBlock rows={6} />
          ) : attError ? (
            <ErrorBlock message={attError} onRetry={reloadAttendance} />
          ) : attendance.length === 0 ? (
            <Card><EmptyState message={t('schedule.noAttendance')} icon={CalendarClock} /></Card>
          ) : (
            <Card className="!p-0 overflow-hidden">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('common.date')}</th>
                      <th>{t('schedule.employee')}</th>
                      <th className="text-center">{t('schedule.checkIn')}</th>
                      <th className="text-center">{t('schedule.checkOut')}</th>
                      <th className="hidden sm:table-cell text-end">{t('schedule.minutesLate')}</th>
                      <th>{t('common.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.map((record) => (
                      <tr key={record.id}>
                        <td className="text-sm whitespace-nowrap">{formatDate(record.workDate, lang)}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <Avatar name={record.user?.fullName} src={record.user?.avatarUrl} size="xs" />
                            <span className="text-sm truncate max-w-[140px]">
                              {lang === 'ar'
                                ? record.user?.fullNameAr || record.user?.fullName
                                : record.user?.fullName}
                            </span>
                          </div>
                        </td>
                        <td className="text-center tabular-nums text-sm">{formatTime(record.checkIn)}</td>
                        <td className="text-center tabular-nums text-sm">{formatTime(record.checkOut)}</td>
                        <td className="hidden sm:table-cell text-end tabular-nums text-sm">
                          {record.minutesLate > 0 ? (
                            <span className="text-amber-600 dark:text-amber-400">{record.minutesLate}</span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          <Badge status={record.status}>{t(`schedule.status${record.status}`)}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* ---------- add shift ---------- */}
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('schedule.addShift')}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal(false)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={saveShift} disabled={saving}>
              {saving && <Spinner />}
              {t('common.save')}
            </button>
          </>
        }
      >
        <form onSubmit={saveShift} className="space-y-4">
          <div>
            <label className="label">{t('schedule.employee')} *</label>
            <select
              className="input"
              required
              value={form.userId}
              onChange={(e) => setForm((f) => ({ ...f, userId: e.target.value }))}
            >
              <option value="">—</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {lang === 'ar' ? s.fullNameAr || s.fullName : s.fullName} — {t(`roles.${s.role}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">{t('schedule.dayOfWeek')} *</label>
            <select
              className="input"
              value={form.dayOfWeek}
              onChange={(e) => setForm((f) => ({ ...f, dayOfWeek: e.target.value }))}
            >
              {DAYS.map((day) => (
                <option key={day} value={day}>{t(`schedule.days.${day}`)}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">{t('schedule.startTime')} *</label>
              <input
                className="input"
                type="time"
                required
                value={form.startTime}
                onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">{t('schedule.endTime')} *</label>
              <input
                className="input"
                type="time"
                required
                value={form.endTime}
                onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
              />
            </div>
          </div>
        </form>
      </Modal>

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
