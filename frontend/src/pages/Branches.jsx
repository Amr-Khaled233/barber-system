import { useState } from 'react';
import { Building2, Plus, Pencil, Power, Users, Scissors, CalendarDays, UserCog } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { api } from '../api/client.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatNumber } from '../utils/format.js';

const EMPTY_FORM = {
  code: '', name: '', nameAr: '', city: '', address: '', addressAr: '',
  phone: '', openingTime: '10:00', closingTime: '23:00', currency: 'EGP',
};

export default function Branches() {
  const { can } = useAuth();
  const { t, lang, pick } = useI18n();
  const { data, loading, error, reload } = useFetch('/branches');
  const { post, patch, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [modal, setModal] = useState(null); // { mode: 'create'|'edit', branch }
  const [form, setForm] = useState(EMPTY_FORM);
  const [confirm, setConfirm] = useState(null);
  const [managerModal, setManagerModal] = useState(null);
  const [staffOptions, setStaffOptions] = useState([]);
  const [selectedManager, setSelectedManager] = useState('');

  const branches = data?.branches ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModal({ mode: 'create' });
  };

  const openEdit = (branch) => {
    setForm({
      code: branch.code, name: branch.name, nameAr: branch.nameAr,
      city: branch.city ?? '', address: branch.address ?? '', addressAr: branch.addressAr ?? '',
      phone: branch.phone ?? '', openingTime: branch.openingTime, closingTime: branch.closingTime,
      currency: branch.currency,
    });
    setModal({ mode: 'edit', branch });
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      if (modal.mode === 'create') {
        await post('/branches', form);
        showToast(t('branches.createdOk'));
      } else {
        await patch(`/branches/${modal.branch.id}`, form);
        showToast(t('common.saved'));
      }
      setModal(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const openManagerPicker = async (branch) => {
    setManagerModal(branch);
    setSelectedManager(branch.managerId ?? '');
    try {
      const { data: staffData } = await api.get('/staff', {
        params: { pageSize: 100 },
        headers: { 'X-Branch-Id': branch.id },
      });
      setStaffOptions((staffData.items ?? []).filter((s) => s.status === 'ACTIVE'));
    } catch {
      setStaffOptions([]);
    }
  };

  const saveManager = async () => {
    try {
      await patch(
        `/branches/${managerModal.id}/manager`,
        { managerId: selectedManager || null, confirm: true },
        { headers: { 'X-Confirm-Action': 'true' } },
      );
      showToast(t('common.saved'));
      setManagerModal(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const toggleActive = async (branch) => {
    try {
      await patch(
        `/branches/${branch.id}/status`,
        { isActive: !branch.isActive, confirm: true },
        { headers: { 'X-Confirm-Action': 'true' } },
      );
      showToast(t('common.saved'));
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doDelete = async () => {
    try {
      const result = await del(`/branches/${confirm.id}`, { headers: { 'X-Confirm-Action': 'true' } });
      showToast(result.message ?? t('common.saved'), result.archived ? 'info' : 'success');
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  if (loading) return <LoadingBlock rows={4} />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;

  return (
    <>
      <PageHeader title={t('branches.title')} subtitle={t('branches.subtitle')}>
        {can(P.BRANCH_CREATE) && (
          <button className="btn-primary" onClick={openCreate}>
            <Plus size={17} />
            {t('branches.addBranch')}
          </button>
        )}
      </PageHeader>

      {branches.length === 0 ? (
        <Card>
          <EmptyState message={t('common.noData')} icon={Building2} />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {branches.map((branch) => (
            <Card key={branch.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-gold-500/12 text-gold-600 dark:text-gold-400 grid place-items-center shrink-0">
                    <Building2 size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold truncate">{pick(branch)}</h3>
                    <p className="text-[11px] text-ink-500">{branch.code} · {branch.city}</p>
                  </div>
                </div>
                <Badge status={branch.isActive ? 'ACTIVE' : 'ARCHIVED'}>
                  {branch.isActive ? t('branches.active') : t('branches.inactive')}
                </Badge>
              </div>

              <div className="space-y-1.5 text-xs text-ink-500 dark:text-ink-400 mb-4">
                {branch.address && <p className="truncate">{pick(branch, 'address')}</p>}
                {branch.phone && <p dir="ltr">{branch.phone}</p>}
                <p>{branch.openingTime} — {branch.closingTime}</p>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-4">
                {[
                  { icon: Users, value: branch._count?.users, label: t('branches.employees') },
                  { icon: Scissors, value: branch._count?.services, label: t('branches.services') },
                  { icon: CalendarDays, value: branch._count?.appointments, label: t('branches.appointments') },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-lg bg-ink-50 dark:bg-ink-800/50 p-2.5 text-center">
                    <stat.icon size={14} className="mx-auto text-ink-400 mb-1" />
                    <p className="text-base font-extrabold tabular-nums leading-none">
                      {formatNumber(stat.value ?? 0, lang)}
                    </p>
                    <p className="text-[10px] text-ink-500 mt-1 truncate">{stat.label}</p>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-3 mt-auto border-t border-ink-100 dark:border-ink-800">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {branch.manager ? (
                    <>
                      <Avatar name={branch.manager.fullName} src={branch.manager.avatarUrl} size="xs" />
                      <span className="text-xs truncate">
                        {lang === 'ar'
                          ? branch.manager.fullNameAr || branch.manager.fullName
                          : branch.manager.fullName}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-ink-400">{t('branches.noManager')}</span>
                  )}
                </div>

                <div className="flex gap-1 shrink-0">
                  {can(P.STAFF_ASSIGN_MANAGER) && (
                    <button
                      className="btn-ghost !p-2 rounded-lg"
                      onClick={() => openManagerPicker(branch)}
                      title={t('branches.assignManager')}
                    >
                      <UserCog size={16} />
                    </button>
                  )}
                  {can(P.BRANCH_UPDATE) && (
                    <button className="btn-ghost !p-2 rounded-lg" onClick={() => openEdit(branch)} title={t('common.edit')}>
                      <Pencil size={16} />
                    </button>
                  )}
                  {can(P.BRANCH_DELETE) && (
                    <button
                      className="btn-ghost !p-2 rounded-lg text-red-500"
                      onClick={() => toggleActive(branch)}
                      title={branch.isActive ? t('branches.deactivate') : t('branches.activate')}
                    >
                      <Power size={16} />
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* ---------- create / edit ---------- */}
      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? t('branches.addBranch') : t('branches.editBranch')}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal(null)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={save} disabled={saving}>
              {saving && <Spinner />}
              {t('common.save')}
            </button>
          </>
        }
      >
        <form onSubmit={save} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">{t('branches.code')} *</label>
            <input className="input" required dir="ltr" value={form.code} onChange={update('code')} placeholder="MAADI" />
          </div>
          <div>
            <label className="label">{t('branches.city')}</label>
            <input className="input" value={form.city} onChange={update('city')} />
          </div>
          <div>
            <label className="label">{t('common.name')} (EN) *</label>
            <input className="input" required dir="ltr" value={form.name} onChange={update('name')} />
          </div>
          <div>
            <label className="label">{t('common.nameAr')} *</label>
            <input className="input" required dir="rtl" value={form.nameAr} onChange={update('nameAr')} />
          </div>
          <div>
            <label className="label">{t('branches.address')} (EN)</label>
            <input className="input" dir="ltr" value={form.address} onChange={update('address')} />
          </div>
          <div>
            <label className="label">{t('branches.address')} (AR)</label>
            <input className="input" dir="rtl" value={form.addressAr} onChange={update('addressAr')} />
          </div>
          <div>
            <label className="label">{t('common.phone')}</label>
            <input className="input" dir="ltr" value={form.phone} onChange={update('phone')} />
          </div>
          <div>
            <label className="label">{t('common.currency')}</label>
            <input className="input" dir="ltr" value={form.currency} onChange={update('currency')} />
          </div>
          <div>
            <label className="label">{t('branches.openingTime')}</label>
            <input className="input" type="time" value={form.openingTime} onChange={update('openingTime')} />
          </div>
          <div>
            <label className="label">{t('branches.closingTime')}</label>
            <input className="input" type="time" value={form.closingTime} onChange={update('closingTime')} />
          </div>
        </form>
      </Modal>

      {/* ---------- assign manager ---------- */}
      <Modal
        open={Boolean(managerModal)}
        onClose={() => setManagerModal(null)}
        title={t('branches.assignManager')}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setManagerModal(null)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={saveManager} disabled={saving}>
              {saving && <Spinner />}
              {t('common.confirm')}
            </button>
          </>
        }
      >
        <p className="text-sm text-ink-500 dark:text-ink-400 mb-3">
          {managerModal && pick(managerModal)}
        </p>
        <select className="input" value={selectedManager} onChange={(e) => setSelectedManager(e.target.value)}>
          <option value="">{t('branches.noManager')}</option>
          {staffOptions.map((s) => (
            <option key={s.id} value={s.id}>
              {lang === 'ar' ? s.fullNameAr || s.fullName : s.fullName} — {t(`roles.${s.role}`)}
            </option>
          ))}
        </select>
        <p className="text-xs text-ink-500 mt-3">{t('confirm.warning')}</p>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={doDelete}
        message={t('branches.confirmDelete')}
        danger
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
