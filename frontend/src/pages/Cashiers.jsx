import { useState } from 'react';
import { Users, Plus, Pencil, Ban, CheckCircle2, Trash2, Info } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatDateTime } from '../utils/format.js';

const CONFIRM = { headers: { 'X-Confirm-Action': 'true' } };
const EMPTY = { fullName: '', fullNameAr: '', email: '', phone: '', password: '', branchId: '' };

export default function Cashiers() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang, pick } = useI18n();
  const { post, patch, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const { data, loading, error, reload } = useFetch('/users');

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [confirm, setConfirm] = useState(null);
  const [tempPassword, setTempPassword] = useState(null);

  const cashiers = data?.users ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const openCreate = () => {
    setForm({
      ...EMPTY,
      branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id ?? '',
    });
    setModal({ mode: 'create' });
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      if (modal.mode === 'create') {
        const result = await post('/users', {
          ...form,
          password: form.password || undefined,
        });
        setModal(null);
        if (result.temporaryPassword) setTempPassword(result.temporaryPassword);
        else showToast(t('common.saved'));
      } else {
        const { password: _p, email: _e, ...data } = form;
        await patch(`/users/${modal.user.id}`, data);
        setModal(null);
        showToast(t('common.saved'));
      }
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const toggleStatus = async (user) => {
    try {
      await patch(`/users/${user.id}`, {
        status: user.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED',
      });
      showToast(t('common.saved'));
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doDelete = async () => {
    try {
      const result = await del(`/users/${confirm.id}`, CONFIRM);
      showToast(result.message ?? t('common.saved'), result.archived ? 'info' : 'success');
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('cashiers.title')} subtitle={t('cashiers.subtitle')}>
        {can(P.USER_MANAGE) && (
          <button className="btn-primary" onClick={openCreate}>
            <Plus size={17} />
            {t('cashiers.addCashier')}
          </button>
        )}
      </PageHeader>

      {loading ? (
        <LoadingBlock rows={4} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : cashiers.length === 0 ? (
        <Card>
          <EmptyState message={t('cashiers.noCashiers')} icon={Users} />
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
                  <th className="hidden xl:table-cell">{t('cashiers.lastLogin')}</th>
                  <th className="text-center">{t('common.status')}</th>
                  <th className="text-center">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {cashiers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={user.fullName} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">
                            {lang === 'ar' ? user.fullNameAr || user.fullName : user.fullName}
                          </p>
                          <p className="text-[11px] text-ink-500 truncate" dir="ltr">
                            {user.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden md:table-cell text-sm" dir="ltr">{user.phone ?? '—'}</td>
                    <td className="hidden lg:table-cell text-sm text-ink-500">
                      {pick(user.branch)}
                    </td>
                    <td className="hidden xl:table-cell text-xs text-ink-500">
                      {user.lastLoginAt ? formatDateTime(user.lastLoginAt, lang) : '—'}
                    </td>
                    <td className="text-center">
                      <Badge status={user.status}>
                        {user.status === 'ACTIVE' ? t('common.active') : t('common.inactive')}
                      </Badge>
                    </td>
                    <td>
                      <div className="flex justify-center gap-0.5">
                        <button
                          className="btn-ghost !p-2 rounded-lg"
                          title={t('common.edit')}
                          onClick={() => {
                            setForm({
                              fullName: user.fullName,
                              fullNameAr: user.fullNameAr ?? '',
                              email: user.email,
                              phone: user.phone ?? '',
                              password: '',
                              branchId: user.branchId ?? '',
                            });
                            setModal({ mode: 'edit', user });
                          }}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className={`btn-ghost !p-2 rounded-lg ${
                            user.status === 'SUSPENDED' ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                          title={
                            user.status === 'SUSPENDED'
                              ? t('cashiers.reactivate')
                              : t('cashiers.suspend')
                          }
                          onClick={() => toggleStatus(user)}
                        >
                          {user.status === 'SUSPENDED' ? (
                            <CheckCircle2 size={15} />
                          ) : (
                            <Ban size={15} />
                          )}
                        </button>
                        <button
                          className="btn-ghost !p-2 rounded-lg text-red-500"
                          title={t('common.delete')}
                          onClick={() => setConfirm(user)}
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

      {/* ---------- create / edit ---------- */}
      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? t('cashiers.addCashier') : t('cashiers.editCashier')}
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
            <input className="input" required minLength={3} value={form.fullName} onChange={update('fullName')} />
          </div>
          <div>
            <label className="label">{t('common.nameAr')}</label>
            <input className="input" dir="rtl" value={form.fullNameAr} onChange={update('fullNameAr')} />
          </div>
          <div>
            <label className="label">{t('common.email')} *</label>
            <input
              className="input"
              type="email"
              required
              dir="ltr"
              disabled={modal?.mode === 'edit'}
              value={form.email}
              onChange={update('email')}
            />
          </div>
          <div>
            <label className="label">{t('common.phone')}</label>
            <input className="input" dir="ltr" value={form.phone} onChange={update('phone')} />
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

          {modal?.mode === 'create' && (
            <div className="sm:col-span-2">
              <label className="label">
                {t('common.password')}{' '}
                <span className="normal-case font-normal">({t('common.optional')})</span>
              </label>
              <input
                className="input"
                type="text"
                dir="ltr"
                minLength={8}
                value={form.password}
                onChange={update('password')}
                placeholder={t('cashiers.passwordHint')}
              />
            </div>
          )}
        </form>
      </Modal>

      {/* ---------- temporary password ---------- */}
      <Modal
        open={Boolean(tempPassword)}
        onClose={() => setTempPassword(null)}
        title={t('cashiers.temporaryPassword')}
        size="sm"
        footer={
          <button className="btn-primary" onClick={() => setTempPassword(null)}>
            {t('common.close')}
          </button>
        }
      >
        <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/10
                        border border-amber-200 dark:border-amber-500/20 px-3.5 py-3 mb-3">
          <Info size={16} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-800 dark:text-amber-300">{t('cashiers.copyPassword')}</p>
        </div>
        <div
          className="rounded-lg bg-ink-900 text-gold-400 font-mono text-lg px-4 py-3 text-center select-all"
          dir="ltr"
        >
          {tempPassword}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={doDelete}
        message={t('cashiers.confirmDelete')}
        danger
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
