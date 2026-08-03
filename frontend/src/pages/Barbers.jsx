import { useState } from 'react';
import { Scissors, Plus, Pencil, Power, Trash2, Info } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatDate, avatarColor, initials } from '../utils/format.js';

const CONFIRM = { headers: { 'X-Confirm-Action': 'true' } };
const EMPTY = { fullName: '', fullNameAr: '', phone: '', commissionPercent: 40, branchId: '', note: '' };

export default function Barbers() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang, pick } = useI18n();
  const { post, patch, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const { data, loading, error, reload } = useFetch('/barbers', {
    params: { includeInactive: 'true' },
  });

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [confirm, setConfirm] = useState(null);

  const barbers = data?.barbers ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const openCreate = () => {
    setForm({
      ...EMPTY,
      branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id ?? '',
    });
    setModal({ mode: 'create' });
  };

  const openEdit = (barber) => {
    setForm({
      fullName: barber.fullName,
      fullNameAr: barber.fullNameAr ?? '',
      phone: barber.phone ?? '',
      commissionPercent: barber.commissionPercent,
      branchId: barber.branchId,
      note: barber.note ?? '',
    });
    setModal({ mode: 'edit', barber });
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form, commissionPercent: Number(form.commissionPercent) };
      if (modal.mode === 'create') await post('/barbers', payload);
      else await patch(`/barbers/${modal.barber.id}`, payload);
      showToast(t('common.saved'));
      setModal(null);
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

  return (
    <>
      <PageHeader title={t('barbers.title')} subtitle={t('barbers.subtitle')}>
        {can(P.BARBER_MANAGE) && (
          <button className="btn-primary" onClick={openCreate}>
            <Plus size={17} />
            {t('barbers.addBarber')}
          </button>
        )}
      </PageHeader>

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
                  <th>{t('barbers.commission')}</th>
                  <th className="hidden xl:table-cell">{t('barbers.hiredAt')}</th>
                  <th>{t('common.status')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {barbers.map((barber) => (
                  <tr key={barber.id} className={barber.isActive ? '' : 'opacity-55'}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-9 h-9 rounded-full grid place-items-center text-xs font-bold
                                      text-white shrink-0 ${avatarColor(barber.fullName)}`}
                        >
                          {initials(barber.fullName)}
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
                    <td>
                      <span className="text-base font-extrabold tabular-nums text-gold-600 dark:text-gold-400">
                        {barber.commissionPercent}%
                      </span>
                    </td>
                    <td className="hidden xl:table-cell text-xs text-ink-500">
                      {formatDate(barber.hiredAt, lang)}
                    </td>
                    <td>
                      <Badge status={barber.isActive ? 'ACTIVE' : 'ARCHIVED'}>
                        {barber.isActive ? t('common.active') : t('common.inactive')}
                      </Badge>
                    </td>
                    <td>
                      <div className="flex gap-0.5">
                        <button
                          className="btn-ghost !p-2 rounded-lg"
                          title={t('common.edit')}
                          onClick={() => openEdit(barber)}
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* One modal for everything: details, rate and which branch they work at. */}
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
          <div>
            <label className="label">{t('barbers.commissionPercent')} *</label>
            <input
              className="input font-bold"
              type="number"
              min={0}
              max={100}
              step="0.5"
              required
              value={form.commissionPercent}
              onChange={update('commissionPercent')}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label">{t('common.branch')} *</label>
            <select className="input" required value={form.branchId} onChange={update('branchId')}>
              <option value="">—</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {pick(b)}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label">{t('common.notes')}</label>
            <input className="input" maxLength={255} value={form.note} onChange={update('note')} />
          </div>
        </form>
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
