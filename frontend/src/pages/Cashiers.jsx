import { useState } from 'react';
import { Users, Pencil, Ban, CheckCircle2, Trash2, Check, X, Info, Inbox } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatDateTime, formatDate } from '../utils/format.js';

const CONFIRM = { headers: { 'X-Confirm-Action': 'true' } };

/**
 * The owner does not create cashier accounts. People request one from the
 * login screen, the account is created PENDING and cannot sign in, and this
 * screen is where the owner decides who gets let in.
 */
export default function Cashiers() {
  const { can, branches } = useAuth();
  const { t, lang, pick } = useI18n();
  const { post, patch, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [tab, setTab] = useState('active');

  const active = useFetch('/users');
  const pending = useFetch('/users', { params: { status: 'PENDING' } });

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ fullName: '', fullNameAr: '', phone: '', branchId: '' });
  const [confirm, setConfirm] = useState(null);

  const cashiers = active.data?.users ?? [];
  const requests = pending.data?.users ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const reloadAll = () => {
    active.reload();
    pending.reload();
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    try {
      await patch(`/users/${modal.user.id}`, form);
      setModal(null);
      showToast(t('common.saved'));
      reloadAll();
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
      reloadAll();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const runConfirm = async () => {
    const { type, user } = confirm;
    try {
      if (type === 'approve') {
        await post(`/users/${user.id}/approve`, { confirm: true }, CONFIRM);
        showToast(t('cashiers.approvedOk'));
      } else if (type === 'reject') {
        await post(`/users/${user.id}/reject`, { confirm: true }, CONFIRM);
        showToast(t('cashiers.rejectedOk'));
      } else {
        const result = await del(`/users/${user.id}`, CONFIRM);
        showToast(result.message ?? t('common.saved'), result.archived ? 'info' : 'success');
      }
      setConfirm(null);
      reloadAll();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const confirmMessage = {
    approve: t('cashiers.confirmApprove'),
    reject: t('cashiers.confirmReject'),
    delete: t('cashiers.confirmDelete'),
  }[confirm?.type];

  const displayName = (u) => (lang === 'ar' ? u.fullNameAr || u.fullName : u.fullName);

  return (
    <>
      <PageHeader title={t('cashiers.title')} />

      <div className="mb-4 flex items-start gap-2 rounded-lg bg-sky-50 dark:bg-sky-500/10
                      border border-sky-200 dark:border-sky-500/20 px-3.5 py-3">
        <Info size={16} className="text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <p className="text-xs text-sky-800 dark:text-sky-300">{t('cashiers.hint')}</p>
      </div>

      <div className="flex gap-1 mb-4 p-1 rounded-xl bg-ink-100 dark:bg-ink-800/60 w-fit">
        {[
          { key: 'active', label: t('cashiers.tabActive') },
          { key: 'requests', label: t('cashiers.tabRequests'), count: requests.length },
        ].map((item) => (
          <button
            key={item.key}
            onClick={() => setTab(item.key)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold
                        transition-colors ${
                          tab === item.key
                            ? 'bg-white dark:bg-ink-900 shadow-sm'
                            : 'text-ink-500 hover:text-ink-700 dark:hover:text-ink-200'
                        }`}
          >
            {item.label}
            {item.count > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-[10px]
                               font-bold text-white grid place-items-center">
                {item.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ======================================================= REQUESTS */}
      {tab === 'requests' &&
        (pending.loading ? (
          <LoadingBlock rows={3} />
        ) : pending.error ? (
          <ErrorBlock message={pending.error} onRetry={pending.reload} />
        ) : requests.length === 0 ? (
          <Card>
            <EmptyState message={t('cashiers.noRequests')} icon={Inbox} />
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
                    <th className="hidden xl:table-cell">{t('cashiers.note')}</th>
                    <th className="hidden sm:table-cell">{t('cashiers.requestedOn')}</th>
                    <th>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar name={user.fullName} size="sm" />
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{displayName(user)}</p>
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
                      <td className="hidden xl:table-cell text-xs text-ink-500 max-w-[220px] truncate">
                        {user.requestNote ?? '—'}
                      </td>
                      <td className="hidden sm:table-cell text-xs text-ink-500">
                        {formatDate(user.createdAt, lang)}
                      </td>
                      <td>
                        <div className="flex gap-1.5">
                          <button
                            className="btn-primary btn-sm"
                            onClick={() => setConfirm({ type: 'approve', user })}
                          >
                            <Check size={14} />
                            {t('cashiers.approve')}
                          </button>
                          <button
                            className="btn-danger btn-sm"
                            onClick={() => setConfirm({ type: 'reject', user })}
                          >
                            <X size={14} />
                            {t('cashiers.reject')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}

      {/* ========================================================= ACTIVE */}
      {tab === 'active' &&
        (active.loading ? (
          <LoadingBlock rows={4} />
        ) : active.error ? (
          <ErrorBlock message={active.error} onRetry={active.reload} />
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
                    <th>{t('common.status')}</th>
                    <th>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {cashiers.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar name={user.fullName} size="sm" />
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{displayName(user)}</p>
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
                      <td>
                        <Badge status={user.status}>
                          {user.status === 'ACTIVE' ? t('common.active') : t('common.inactive')}
                        </Badge>
                      </td>
                      <td>
                        {can(P.USER_MANAGE) && (
                          <div className="flex gap-0.5">
                            <button
                              className="btn-ghost !p-2 rounded-lg"
                              title={t('common.edit')}
                              onClick={() => {
                                setForm({
                                  fullName: user.fullName,
                                  fullNameAr: user.fullNameAr ?? '',
                                  phone: user.phone ?? '',
                                  branchId: user.branchId ?? '',
                                });
                                setModal({ user });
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
                              onClick={() => setConfirm({ type: 'delete', user })}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}

      {/* ---------- edit ---------- */}
      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={t('cashiers.editCashier')}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal(null)}>
              {t('common.cancel')}
            </button>
            <button className="btn-primary" onClick={saveEdit} disabled={saving}>
              {saving && <Spinner />}
              {t('common.save')}
            </button>
          </>
        }
      >
        <form onSubmit={saveEdit} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">{t('common.nameEn')} *</label>
            <input className="input" required minLength={3} value={form.fullName} onChange={update('fullName')} />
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
            <label className="label">{t('common.branch')} *</label>
            <select className="input" required value={form.branchId} onChange={update('branchId')}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {pick(b)}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={runConfirm}
        message={confirmMessage}
        danger={confirm?.type !== 'approve'}
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
