import { useState } from 'react';
import { CalendarDays, Plus, ChevronLeft, ChevronRight, Play, Check, X, Receipt } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, EmptyState, LoadingBlock,
  ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { dayjs, formatTime, formatDate, formatMoney } from '../utils/format.js';

export default function Appointments() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang, pick, isRtl } = useI18n();
  const { post, patch, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [date, setDate] = useState(dayjs().format('YYYY-MM-DD'));
  const { data, loading, error, reload } = useFetch('/appointments/agenda/today', {
    params: { date },
  });
  const { data: staffData } = useFetch('/staff', { params: { role: 'BARBER', pageSize: 100 } });
  const { data: servicesData } = useFetch('/services');
  const { data: customersData } = useFetch('/customers', { params: { pageSize: 200 } });

  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({
    mode: 'new', customerId: '', fullName: '', phone: '',
    barberId: '', startAt: dayjs().add(1, 'hour').format('YYYY-MM-DDTHH:mm'), serviceIds: [], notes: '',
  });

  const appointments = data?.appointments ?? [];
  const barbers = (staffData?.items ?? []).filter((s) => s.role === 'BARBER' && s.status === 'ACTIVE');
  const services = servicesData?.services ?? [];
  const customers = customersData?.items ?? [];

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const selectedServices = services.filter((s) => form.serviceIds.includes(s.id));
  const totalDuration = selectedServices.reduce((sum, s) => sum + s.durationMin, 0);
  const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0);

  const Prev = isRtl ? ChevronRight : ChevronLeft;
  const Next = isRtl ? ChevronLeft : ChevronRight;

  const submit = async (e) => {
    e.preventDefault();
    if (!form.serviceIds.length) {
      showToast(t('appointments.services'), 'error');
      return;
    }
    try {
      await post('/appointments', {
        branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id,
        barberId: form.barberId,
        startAt: new Date(form.startAt).toISOString(),
        serviceIds: form.serviceIds,
        notes: form.notes || undefined,
        ...(form.mode === 'existing'
          ? { customerId: form.customerId }
          : { customer: { fullName: form.fullName, phone: form.phone } }),
      });
      showToast(t('common.saved'));
      setModal(false);
      setForm((f) => ({ ...f, fullName: '', phone: '', serviceIds: [], notes: '' }));
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const changeStatus = async (appointment, status) => {
    try {
      await patch(`/appointments/${appointment.id}/status`, { status });
      showToast(t('common.saved'));
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('appointments.title')} subtitle={t('appointments.subtitle')}>
        {can(P.APPOINTMENT_MANAGE) && (
          <button className="btn-primary" onClick={() => setModal(true)}>
            <Plus size={17} />
            {t('appointments.newAppointment')}
          </button>
        )}
      </PageHeader>

      {/* ---------- date navigator ---------- */}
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
            <button className="btn-ghost btn-sm" onClick={() => setDate(dayjs().format('YYYY-MM-DD'))}>
              {t('common.today')}
            </button>
          </div>

          <button
            className="btn-secondary btn-sm"
            onClick={() => setDate(dayjs(date).add(1, 'day').format('YYYY-MM-DD'))}
          >
            <Next size={16} />
          </button>
        </div>
      </Card>

      {loading ? (
        <LoadingBlock rows={5} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : appointments.length === 0 ? (
        <Card><EmptyState message={t('appointments.noAppointments')} icon={CalendarDays} /></Card>
      ) : (
        <div className="space-y-3">
          {appointments.map((appt) => (
            <Card key={appt.id} className="!p-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {/* time block */}
                <div className="flex sm:flex-col items-center gap-2 sm:gap-0 sm:w-20 shrink-0
                                sm:border-e sm:pe-4 border-ink-100 dark:border-ink-800">
                  <p className="text-xl font-extrabold text-gold-600 dark:text-gold-400 tabular-nums leading-none">
                    {formatTime(appt.startAt)}
                  </p>
                  <p className="text-[11px] text-ink-500">
                    {formatTime(appt.endAt)}
                  </p>
                </div>

                {/* details */}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <p className="font-bold truncate">{appt.customer?.fullName}</p>
                    <Badge status={appt.status}>{t(`appointments.status${appt.status}`)}</Badge>
                  </div>
                  <p className="text-xs text-ink-500 mb-2" dir="ltr">{appt.customer?.phone}</p>

                  <div className="flex flex-wrap gap-1.5">
                    {appt.services?.map((s) => (
                      <span
                        key={s.id}
                        className="badge text-[11px]"
                        style={{
                          background: `${s.service?.color ?? '#C9A227'}1A`,
                          color: s.service?.color ?? '#C9A227',
                        }}
                      >
                        {pick(s.service ?? s)}
                      </span>
                    ))}
                  </div>
                </div>

                {/* barber + total */}
                <div className="flex items-center gap-3 sm:flex-col sm:items-end shrink-0">
                  <div className="flex items-center gap-2">
                    <Avatar name={appt.barber?.fullName} src={appt.barber?.avatarUrl} size="xs" />
                    <span className="text-xs truncate max-w-[110px]">
                      {lang === 'ar' ? appt.barber?.fullNameAr || appt.barber?.fullName : appt.barber?.fullName}
                    </span>
                  </div>
                  <p className="text-sm font-bold tabular-nums">{formatMoney(appt.total, lang)}</p>
                </div>

                {/* actions */}
                <div className="flex gap-1.5 shrink-0 flex-wrap">
                  {['PENDING', 'CONFIRMED'].includes(appt.status) && (
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() => changeStatus(appt, 'IN_PROGRESS')}
                      title={t('appointments.markInProgress')}
                    >
                      <Play size={14} />
                    </button>
                  )}
                  {['PENDING', 'CONFIRMED', 'IN_PROGRESS'].includes(appt.status) && (
                    <button
                      className="btn-primary btn-sm"
                      onClick={() => changeStatus(appt, 'COMPLETED')}
                      title={t('appointments.markCompleted')}
                    >
                      <Check size={14} />
                    </button>
                  )}
                  {can(P.APPOINTMENT_MANAGE) && ['PENDING', 'CONFIRMED'].includes(appt.status) && (
                    <button
                      className="btn-ghost btn-sm text-red-500"
                      onClick={() => changeStatus(appt, 'CANCELLED')}
                      title={t('appointments.cancel')}
                    >
                      <X size={14} />
                    </button>
                  )}
                  {appt.invoice && (
                    <span className="badge bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                      <Receipt size={12} />
                      {appt.invoice.invoiceNumber}
                    </span>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* ---------- new appointment ---------- */}
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('appointments.newAppointment')}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal(false)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={submit} disabled={saving}>
              {saving && <Spinner />}
              {t('common.create')}
            </button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          {/* customer mode */}
          <div className="flex gap-1 p-1 rounded-lg bg-ink-100 dark:bg-ink-800/60">
            {['new', 'existing'].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setForm((f) => ({ ...f, mode }))}
                className={`flex-1 px-3 py-2 rounded-md text-sm font-semibold transition-colors ${
                  form.mode === mode
                    ? 'bg-white dark:bg-ink-900 shadow-sm'
                    : 'text-ink-500'
                }`}
              >
                {mode === 'new' ? t('appointments.newCustomer') : t('appointments.existingCustomer')}
              </button>
            ))}
          </div>

          {form.mode === 'new' ? (
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">{t('common.name')} *</label>
                <input className="input" required={form.mode === 'new'} value={form.fullName} onChange={update('fullName')} />
              </div>
              <div>
                <label className="label">{t('common.phone')} *</label>
                <input className="input" required={form.mode === 'new'} dir="ltr" value={form.phone} onChange={update('phone')} />
              </div>
            </div>
          ) : (
            <div>
              <label className="label">{t('appointments.customer')} *</label>
              <select className="input" required value={form.customerId} onChange={update('customerId')}>
                <option value="">—</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.fullName} — {c.phone}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('appointments.barber')} *</label>
              <select className="input" required value={form.barberId} onChange={update('barberId')}>
                <option value="">—</option>
                {barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'ar' ? b.fullNameAr || b.fullName : b.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{t('appointments.startTime')} *</label>
              <input className="input" type="datetime-local" required value={form.startAt} onChange={update('startAt')} />
            </div>
          </div>

          <div>
            <label className="label">{t('appointments.services')} *</label>
            <div className="grid sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto p-2 rounded-lg border border-ink-200 dark:border-ink-700">
              {services.map((service) => {
                const selected = form.serviceIds.includes(service.id);
                return (
                  <button
                    key={service.id}
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        serviceIds: selected
                          ? f.serviceIds.filter((id) => id !== service.id)
                          : [...f.serviceIds, service.id],
                      }))
                    }
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-start transition-colors ${
                      selected
                        ? 'border-gold-500 bg-gold-50 dark:bg-gold-500/10'
                        : 'border-ink-200 dark:border-ink-700 hover:border-ink-300'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium truncate">{pick(service)}</span>
                      <span className="block text-[11px] text-ink-500">
                        {service.durationMin} {t('appointments.minutes')}
                      </span>
                    </span>
                    <span className="text-sm font-bold tabular-nums shrink-0">
                      {formatMoney(service.price, lang)}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedServices.length > 0 && (
              <div className="flex justify-between mt-2 px-1 text-sm">
                <span className="text-ink-500">
                  {totalDuration} {t('appointments.minutes')}
                </span>
                <span className="font-bold">{formatMoney(totalPrice, lang)}</span>
              </div>
            )}
          </div>

          <div>
            <label className="label">{t('common.notes')}</label>
            <textarea className="input min-h-[60px]" maxLength={500} value={form.notes} onChange={update('notes')} />
          </div>
        </form>
      </Modal>

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
