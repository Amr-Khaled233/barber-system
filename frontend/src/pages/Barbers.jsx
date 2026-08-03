import { useState } from 'react';
import { Scissors, Plus, Pencil, Percent, Power, Trash2, History, Info } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { api } from '../api/client.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatDate, formatMoney } from '../utils/format.js';

const CONFIRM = { headers: { 'X-Confirm-Action': 'true' } };
const COLORS = ['#C9A227', '#3B82F6', '#10B981', '#8B5CF6', '#F59E0B', '#EC4899', '#14B8A6', '#EF4444'];
const EMPTY = { fullName: '', fullNameAr: '', phone: '', commissionPercent: 40, color: COLORS[0], note: '' };

export default function Barbers() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang, pick } = useI18n();
  const { post, patch, put, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const { data, loading, error, reload } = useFetch('/barbers', {
    params: { includeInactive: 'true' },
  });

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [rateModal, setRateModal] = useState(null);
  const [rateForm, setRateForm] = useState({ percent: 40, note: '' });
  const [historyOf, setHistoryOf] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const barbers = data?.barbers ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const targetBranchId = activeBranchId !== 'all' ? activeBranchId : branches[0]?.id;

  const save = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        commissionPercent: Number(form.commissionPercent),
        branchId: targetBranchId,
      };
      if (modal.mode === 'create') await post('/barbers', payload);
      else await patch(`/barbers/${modal.barber.id}`, payload);
      showToast(t('common.saved'));
      setModal(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const saveRate = async () => {
    try {
      await put(
        `/barbers/${rateModal.id}/commission`,
        { percent: Number(rateForm.percent), note: rateForm.note || undefined, confirm: true },
        CONFIRM,
      );
      showToast(t('common.saved'));
      setRateModal(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const toggleActive = async (barber) => {
    try {
      await patch(`/barbers/${barber.id}`, { isActive: !barber.isActive });
      showToast(t('common.saved'));
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doDelete = async () => {
    try {
      const result = await del(`/barbers/${confirm.id}`, CONFIRM);
      showToast(result.message ?? t('common.saved'), result.archived ? 'info' : 'success');
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const openHistory = async (barber) => {
    try {
      const { data: detail } = await api.get(`/barbers/${barber.id}`);
      setHistoryOf(detail.barber);
    } catch {
      showToast(t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('barbers.title')} subtitle={t('barbers.subtitle')}>
        {can(P.BARBER_MANAGE) && (
          <button
            className="btn-primary"
            onClick={() => {
              setForm(EMPTY);
              setModal({ mode: 'create' });
            }}
          >
            <Plus size={17} />
            {t('barbers.addBarber')}
          </button>
        )}
      </PageHeader>

      {/* A barber is a payroll record, not a user — say so once, up front. */}
      <div className="mb-4 flex items-start gap-2 rounded-lg bg-sky-50 dark:bg-sky-500/10
                      border border-sky-200 dark:border-sky-500/20 px-3.5 py-3">
        <Info size={16} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <p className="text-xs text-sky-800 dark:text-sky-300">{t('barbers.hint')}</p>
      </div>

      {loading ? (
        <LoadingBlock rows={5} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : barbers.length === 0 ? (
        <Card>
          <EmptyState message={t('barbers.noBarbers')} icon={Scissors} />
        </Card>
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('common.name')}</th>
                  <th className="hidden md:table-cell">{t('common.phone')}</th>
                  <th className="hidden lg:table-cell">{t('common.branch')}</th>
                  <th className="text-center">{t('barbers.commission')}</th>
                  <th className="hidden xl:table-cell">{t('barbers.hiredAt')}</th>
                  <th className="text-center">{t('common.status')}</th>
                  <th className="text-center">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {barbers.map((barber) => (
                  <tr key={barber.id} className={barber.isActive ? '' : 'opacity-55'}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span
                          className="w-9 h-9 rounded-full grid place-items-center text-xs font-bold text-white shrink-0"
                          style={{ background: barber.color ?? '#C9A227' }}
                        >
                          {(barber.fullName ?? '?').slice(0, 2).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold truncate">
                            {lang === 'ar' ? barber.fullNameAr || barber.fullName : barber.fullName}
                          </p>
                          <p className="md:hidden text-[11px] text-ink-500" dir="ltr">
                            {barber.phone}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden md:table-cell text-sm" dir="ltr">{barber.phone ?? '—'}</td>
                    <td className="hidden lg:table-cell text-sm text-ink-500">
                      {pick(barber.branch)}
                    </td>
                    <td className="text-center">
                      <span className="text-base font-extrabold tabular-nums text-gold-600 dark:text-gold-400">
                        {barber.commissionPercent}%
                      </span>
                    </td>
                    <td className="hidden xl:table-cell text-xs text-ink-500">
                      {formatDate(barber.hiredAt, lang)}
                    </td>
                    <td className="text-center">
                      <Badge status={barber.isActive ? 'ACTIVE' : 'ARCHIVED'}>
                        {barber.isActive ? t('common.active') : t('common.inactive')}
                      </Badge>
                    </td>
                    <td>
                      <div className="flex justify-center gap-0.5">
                        {can(P.BARBER_SET_RATE) && (
                          <button
                            className="btn-ghost !p-2 rounded-lg text-gold-600 dark:text-gold-400"
                            title={t('barbers.setCommission')}
                            onClick={() => {
                              setRateForm({ percent: barber.commissionPercent, note: '' });
                              setRateModal(barber);
                            }}
                          >
                            <Percent size={15} />
                          </button>
                        )}
                        {can(P.BARBER_MANAGE) && (
                          <>
                            <button
                              className="btn-ghost !p-2 rounded-lg"
                              title={t('barbers.rateHistory')}
                              onClick={() => openHistory(barber)}
                            >
                              <History size={15} />
                            </button>
                            <button
                              className="btn-ghost !p-2 rounded-lg"
                              title={t('common.edit')}
                              onClick={() => {
                                setForm({
                                  fullName: barber.fullName,
                                  fullNameAr: barber.fullNameAr ?? '',
                                  phone: barber.phone ?? '',
                                  commissionPercent: barber.commissionPercent,
                                  color: barber.color ?? COLORS[0],
                                  note: barber.note ?? '',
                                });
                                setModal({ mode: 'edit', barber });
                              }}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              className={`btn-ghost !p-2 rounded-lg ${barber.isActive ? 'text-amber-600' : 'text-emerald-600'}`}
                              title={barber.isActive ? t('common.deactivate') : t('common.activate')}
                              onClick={() => toggleActive(barber)}
                            >
                              <Power size={15} />
                            </button>
                            <button
                              className="btn-ghost !p-2 rounded-lg text-red-500"
                              title={t('common.delete')}
                              onClick={() => setConfirm(barber)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ---------- create / edit ---------- */}
      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? t('barbers.addBarber') : t('barbers.editBarber')}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal(null)}>
              {t('common.cancel')}
            </button>
            <button className="btn-primary" onClick={save} disabled={saving}>
              {saving && <Spinner />}
              {t('common.save')}
            </button>
          </>
        }
      >
        <form onSubmit={save} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">{t('common.name')} *</label>
            <input className="input" required minLength={2} value={form.fullName} onChange={update('fullName')} />
          </div>
          <div>
            <label className="label">{t('common.nameAr')}</label>
            <input className="input" dir="rtl" value={form.fullNameAr} onChange={update('fullNameAr')} />
          </div>
          <div>
            <label className="label">{t('common.phone')}</label>
            <input className="input" dir="ltr" value={form.phone} onChange={update('phone')} />
          </div>
          {modal?.mode === 'create' && (
            <div>
              <label className="label">{t('barbers.commissionPercent')} *</label>
              <input
                className="input"
                type="number"
                min={0}
                max={100}
                step="0.5"
                required
                value={form.commissionPercent}
                onChange={update('commissionPercent')}
              />
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="label">{t('barbers.color')}</label>
            <div className="flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, color: c }))}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    form.color === c ? 'ring-2 ring-offset-2 ring-gold-500 dark:ring-offset-ink-900 scale-110' : ''
                  }`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="label">{t('common.notes')}</label>
            <input className="input" maxLength={255} value={form.note} onChange={update('note')} />
          </div>
        </form>
      </Modal>

      {/* ---------- change rate ---------- */}
      <Modal
        open={Boolean(rateModal)}
        onClose={() => setRateModal(null)}
        title={t('barbers.setCommission')}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setRateModal(null)}>
              {t('common.cancel')}
            </button>
            <button className="btn-primary" onClick={saveRate} disabled={saving}>
              {saving && <Spinner />}
              {t('common.confirm')}
            </button>
          </>
        }
      >
        {rateModal && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-ink-50 dark:bg-ink-800/50">
              <span
                className="w-9 h-9 rounded-full grid place-items-center text-xs font-bold text-white"
                style={{ background: rateModal.color ?? '#C9A227' }}
              >
                {rateModal.fullName.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <p className="font-semibold text-sm">
                  {lang === 'ar' ? rateModal.fullNameAr || rateModal.fullName : rateModal.fullName}
                </p>
                <p className="text-xs text-ink-500">
                  {t('barbers.current')}: {rateModal.commissionPercent}%
                </p>
              </div>
            </div>

            <div>
              <label className="label">{t('barbers.commissionPercent')} *</label>
              <input
                className="input text-lg font-bold"
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={rateForm.percent}
                onChange={(e) => setRateForm((f) => ({ ...f, percent: e.target.value }))}
              />
            </div>

            <div>
              <label className="label">{t('barbers.noteHint')}</label>
              <input
                className="input"
                maxLength={255}
                value={rateForm.note}
                onChange={(e) => setRateForm((f) => ({ ...f, note: e.target.value }))}
              />
            </div>

            <p className="text-xs text-amber-600 dark:text-amber-400">
              {t('barbers.confirmCommission')}
            </p>
          </div>
        )}
      </Modal>

      {/* ---------- rate history ---------- */}
      <Modal
        open={Boolean(historyOf)}
        onClose={() => setHistoryOf(null)}
        title={t('barbers.rateHistory')}
        footer={
          <button className="btn-secondary" onClick={() => setHistoryOf(null)}>
            {t('common.close')}
          </button>
        }
      >
        {historyOf && (
          <div className="relative ps-5">
            <div className="absolute inset-y-0 start-1.5 w-px bg-ink-200 dark:bg-ink-700" />
            {historyOf.rateHistory?.map((entry) => (
              <div key={entry.id} className="relative pb-5 last:pb-0">
                <span
                  className={`absolute -start-[14px] top-1 w-3 h-3 rounded-full ring-4
                              ring-white dark:ring-ink-900 ${
                                entry.isActive ? 'bg-gold-500' : 'bg-ink-300 dark:bg-ink-600'
                              }`}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-extrabold tabular-nums">{entry.percent}%</span>
                  {entry.isActive && <Badge status="ACTIVE">{t('barbers.current')}</Badge>}
                </div>
                <p className="text-xs text-ink-500 mt-1">
                  {formatDate(entry.effectiveFrom, lang)}
                  {entry.effectiveTo && ` → ${formatDate(entry.effectiveTo, lang)}`}
                  {entry.changedByName && ` · ${t('barbers.changedBy')} ${entry.changedByName}`}
                </p>
                {entry.note && (
                  <p className="text-xs text-ink-600 dark:text-ink-400 mt-1 italic">{entry.note}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={doDelete}
        message={t('barbers.confirmDelete')}
        danger
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
