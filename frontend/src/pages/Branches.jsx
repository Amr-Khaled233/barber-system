import { useState } from 'react';
import {
  Building2, Plus, Pencil, Power, Trash2, Phone, MapPin, Clock,
  Scissors, Tag, Receipt,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatNumber } from '../utils/format.js';

const CONFIRM = { headers: { 'X-Confirm-Action': 'true' } };
const EMPTY = {
  code: '', name: '', nameAr: '', city: '', address: '', addressAr: '',
  phone: '', openingTime: '10:00', closingTime: '23:00', currency: 'EGP',
};

export default function Branches() {
  const { can } = useAuth();
  const { t, lang, pick } = useI18n();
  const { post, patch, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const { data, loading, error, reload } = useFetch('/branches');

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [confirm, setConfirm] = useState(null);

  const branches = data?.branches ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const openEdit = (branch) => {
    setForm({
      code: branch.code,
      name: branch.name,
      nameAr: branch.nameAr,
      city: branch.city ?? '',
      address: branch.address ?? '',
      addressAr: branch.addressAr ?? '',
      phone: branch.phone ?? '',
      openingTime: branch.openingTime,
      closingTime: branch.closingTime,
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

  const toggleActive = async (branch) => {
    try {
      await patch(
        `/branches/${branch.id}/status`,
        { isActive: !branch.isActive, confirm: true },
        CONFIRM,
      );
      showToast(t('common.saved'));
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doDelete = async () => {
    try {
      const result = await del(`/branches/${confirm.id}`, CONFIRM);
      showToast(result.message ?? t('common.saved'), result.archived ? 'info' : 'success');
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('branches.title')} subtitle={t('branches.subtitle')}>
        {can(P.BRANCH_MANAGE) && (
          <button
            className="btn-primary"
            onClick={() => {
              setForm(EMPTY);
              setModal({ mode: 'create' });
            }}
          >
            <Plus size={17} />
            {t('branches.addBranch')}
          </button>
        )}
      </PageHeader>

      {loading ? (
        <LoadingBlock rows={3} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : branches.length === 0 ? (
        <Card>
          <EmptyState message={t('common.noData')} icon={Building2} />
        </Card>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {branches.map((branch) => (
            <Card key={branch.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-gold-500/12 text-gold-600 dark:text-gold-400 grid place-items-center shrink-0">
                    <Building2 size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold truncate">{pick(branch)}</h3>
                    <p className="text-[11px] text-ink-500">
                      {branch.code}
                      {branch.city ? ` · ${branch.city}` : ''}
                    </p>
                  </div>
                </div>
                <Badge status={branch.isActive ? 'ACTIVE' : 'ARCHIVED'}>
                  {branch.isActive ? t('common.active') : t('common.inactive')}
                </Badge>
              </div>

              <div className="space-y-2 text-sm text-ink-600 dark:text-ink-300 mb-4">
                {branch.phone && (
                  <div className="flex items-center gap-2.5">
                    <Phone size={14} className="text-ink-400 shrink-0" />
                    <span dir="ltr">{branch.phone}</span>
                  </div>
                )}
                {(branch.address || branch.addressAr) && (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MapPin size={14} className="text-ink-400 shrink-0" />
                    <span className="truncate">{pick(branch, 'address')}</span>
                  </div>
                )}
                <div className="flex items-center gap-2.5">
                  <Clock size={14} className="text-ink-400 shrink-0" />
                  <span dir="ltr">
                    {branch.openingTime} — {branch.closingTime}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-4">
                {[
                  { icon: Scissors, value: branch._count?.barbers, label: t('branches.barbers') },
                  { icon: Tag, value: branch._count?.services, label: t('branches.services') },
                  { icon: Receipt, value: branch._count?.invoices, label: t('branches.invoices') },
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

              {can(P.BRANCH_MANAGE) && (
                <div className="flex gap-1 pt-3 mt-auto border-t border-ink-100 dark:border-ink-800">
                  <button className="btn-secondary btn-sm flex-1" onClick={() => openEdit(branch)}>
                    <Pencil size={14} />
                    {t('common.edit')}
                  </button>
                  <button
                    className={`btn-ghost !p-2 rounded-lg ${branch.isActive ? 'text-amber-600' : 'text-emerald-600'}`}
                    title={branch.isActive ? t('common.deactivate') : t('common.activate')}
                    onClick={() => toggleActive(branch)}
                  >
                    <Power size={16} />
                  </button>
                  <button
                    className="btn-ghost !p-2 rounded-lg text-red-500"
                    title={t('common.delete')}
                    onClick={() => setConfirm(branch)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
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
            <label className="label">{t('branches.code')} *</label>
            <input className="input" required dir="ltr" value={form.code} onChange={update('code')} placeholder="HELWAN" />
          </div>
          <div>
            <label className="label">{t('common.city')}</label>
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
          <div>
            <label className="label">{t('common.address')} (EN)</label>
            <input className="input" dir="ltr" value={form.address} onChange={update('address')} />
          </div>
          <div>
            <label className="label">{t('common.address')} (AR)</label>
            <input className="input" dir="rtl" value={form.addressAr} onChange={update('addressAr')} />
          </div>
        </form>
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
