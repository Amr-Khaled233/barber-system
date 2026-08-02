import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, Plus, Search, Percent, Ban, CheckCircle2, Trash2, KeyRound, Eye } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Pagination, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatMoney, formatDate } from '../utils/format.js';

const CONFIRM_HEADER = { headers: { 'X-Confirm-Action': 'true' } };

export default function Staff() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang, pick } = useI18n();
  const { toast, showToast, dismissToast } = useToast();
  const { post, patch, put, del, loading: saving } = useMutation();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const { data, loading, error, reload } = useFetch('/staff', {
    params: { page, search: search || undefined, role: roleFilter || undefined },
  });
  const { data: servicesData } = useFetch('/services');

  const [createModal, setCreateModal] = useState(false);
  const [commissionModal, setCommissionModal] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [tempPassword, setTempPassword] = useState(null);

  const [form, setForm] = useState({
    fullName: '', fullNameAr: '', email: '', phone: '',
    role: 'BARBER', defaultCommission: 40, specialtyIds: [], bio: '',
  });
  const [commissionForm, setCommissionForm] = useState({ percent: 40, serviceId: '', note: '' });

  const staff = data?.items ?? [];
  const services = servicesData?.services ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  // A staff member has to be created inside a specific branch.
  const targetBranchId =
    activeBranchId !== 'all' ? activeBranchId : branches[0]?.id;

  const submitCreate = async (e) => {
    e.preventDefault();
    if (!targetBranchId) {
      showToast(t('common.selectBranch'), 'error');
      return;
    }
    try {
      const result = await post('/staff', {
        ...form,
        branchId: targetBranchId,
        defaultCommission: Number(form.defaultCommission),
      });
      setCreateModal(false);
      if (result.temporaryPassword) setTempPassword(result.temporaryPassword);
      else showToast(t('common.saved'));
      setForm({ fullName: '', fullNameAr: '', email: '', phone: '', role: 'BARBER', defaultCommission: 40, specialtyIds: [], bio: '' });
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const submitCommission = async () => {
    try {
      await put(
        `/staff/${commissionModal.id}/commission`,
        {
          percent: Number(commissionForm.percent),
          serviceId: commissionForm.serviceId || null,
          note: commissionForm.note || undefined,
          confirm: true,
        },
        CONFIRM_HEADER,
      );
      showToast(t('common.saved'));
      setCommissionModal(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const runConfirmedAction = async () => {
    const { type, member } = confirmAction;
    try {
      if (type === 'suspend' || type === 'reactivate') {
        await patch(
          `/staff/${member.id}/status`,
          { status: type === 'suspend' ? 'SUSPENDED' : 'ACTIVE', confirm: true },
          CONFIRM_HEADER,
        );
        showToast(t('common.saved'));
      } else if (type === 'delete') {
        const result = await del(`/staff/${member.id}`, CONFIRM_HEADER);
        showToast(result.message ?? t('common.saved'), result.archived ? 'info' : 'success');
      } else if (type === 'reset') {
        const result = await post(`/staff/${member.id}/reset-password`, { confirm: true }, CONFIRM_HEADER);
        setTempPassword(result.temporaryPassword);
      }
      setConfirmAction(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const confirmMessages = {
    suspend: t('staff.confirmSuspend'),
    reactivate: t('common.confirm'),
    delete: t('staff.confirmDelete'),
    reset: t('staff.resetPassword'),
  };

  return (
    <>
      <PageHeader title={t('staff.title')} subtitle={t('staff.subtitle')}>
        {can(P.STAFF_CREATE) && (
          <button className="btn-primary" onClick={() => setCreateModal(true)}>
            <Plus size={17} />
            {t('staff.addStaff')}
          </button>
        )}
      </PageHeader>

      {/* ---------- filters ---------- */}
      <Card className="mb-4 !p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute inset-y-0 my-auto start-3 text-ink-400" />
            <input
              className="input ps-9"
              placeholder={t('common.search')}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <select
            className="input !w-auto"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('common.all')}</option>
            {['BRANCH_MANAGER', 'DEPUTY_MANAGER', 'BARBER', 'RECEPTIONIST'].map((role) => (
              <option key={role} value={role}>{t(`roles.${role}`)}</option>
            ))}
          </select>
        </div>
      </Card>

      {loading ? (
        <LoadingBlock rows={6} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : staff.length === 0 ? (
        <Card><EmptyState message={t('staff.noStaff')} icon={Users} /></Card>
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('common.name')}</th>
                  <th className="hidden md:table-cell">{t('common.role')}</th>
                  <th className="hidden lg:table-cell">{t('common.branch')}</th>
                  <th className="hidden sm:table-cell text-end">{t('staff.commission')}</th>
                  <th className="hidden xl:table-cell">{t('staff.hiredAt')}</th>
                  <th>{t('common.status')}</th>
                  <th className="text-end">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={member.fullName} src={member.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">
                            {lang === 'ar' ? member.fullNameAr || member.fullName : member.fullName}
                          </p>
                          <p className="text-[11px] text-ink-500 truncate" dir="ltr">{member.email}</p>
                          <p className="md:hidden text-[10px] text-ink-400">{t(`roles.${member.role}`)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden md:table-cell text-sm">{t(`roles.${member.role}`)}</td>
                    <td className="hidden lg:table-cell text-sm text-ink-500">
                      {pick(member.primaryBranch)}
                    </td>
                    <td className="hidden sm:table-cell text-end">
                      {member.profile ? (
                        <span className="font-bold tabular-nums text-gold-600 dark:text-gold-400">
                          {member.profile.defaultCommission}%
                        </span>
                      ) : (
                        <span className="text-ink-400">—</span>
                      )}
                    </td>
                    <td className="hidden xl:table-cell text-xs text-ink-500">
                      {member.profile?.hiredAt ? formatDate(member.profile.hiredAt, lang) : '—'}
                    </td>
                    <td>
                      <Badge status={member.status}>
                        {t(`staff.status${member.status.charAt(0)}${member.status.slice(1).toLowerCase()}`)}
                      </Badge>
                    </td>
                    <td>
                      <div className="flex justify-end gap-0.5">
                        <Link to={`/staff/${member.id}`} className="btn-ghost !p-2 rounded-lg" title={t('common.view')}>
                          <Eye size={15} />
                        </Link>

                        {can(P.COMMISSION_UPDATE) && member.role === 'BARBER' && (
                          <button
                            className="btn-ghost !p-2 rounded-lg text-gold-600 dark:text-gold-400"
                            title={t('staff.setCommission')}
                            onClick={() => {
                              setCommissionForm({
                                percent: member.profile?.defaultCommission ?? 40,
                                serviceId: '',
                                note: '',
                              });
                              setCommissionModal(member);
                            }}
                          >
                            <Percent size={15} />
                          </button>
                        )}

                        {can(P.STAFF_UPDATE) && (
                          <button
                            className="btn-ghost !p-2 rounded-lg"
                            title={t('staff.resetPassword')}
                            onClick={() => setConfirmAction({ type: 'reset', member })}
                          >
                            <KeyRound size={15} />
                          </button>
                        )}

                        {can(P.STAFF_SUSPEND) && (
                          <button
                            className={`btn-ghost !p-2 rounded-lg ${member.status === 'SUSPENDED' ? 'text-emerald-600' : 'text-amber-600'}`}
                            title={member.status === 'SUSPENDED' ? t('staff.reactivate') : t('staff.suspend')}
                            onClick={() =>
                              setConfirmAction({
                                type: member.status === 'SUSPENDED' ? 'reactivate' : 'suspend',
                                member,
                              })
                            }
                          >
                            {member.status === 'SUSPENDED' ? <CheckCircle2 size={15} /> : <Ban size={15} />}
                          </button>
                        )}

                        {can(P.STAFF_DELETE) && (
                          <button
                            className="btn-ghost !p-2 rounded-lg text-red-500"
                            title={t('common.delete')}
                            onClick={() => setConfirmAction({ type: 'delete', member })}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4">
            <Pagination meta={data?.meta} onChange={setPage} />
          </div>
        </Card>
      )}

      {/* ---------- create staff ---------- */}
      <Modal
        open={createModal}
        onClose={() => setCreateModal(false)}
        title={t('staff.addStaff')}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setCreateModal(false)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={submitCreate} disabled={saving}>
              {saving && <Spinner />}
              {t('common.create')}
            </button>
          </>
        }
      >
        <form onSubmit={submitCreate} className="grid sm:grid-cols-2 gap-4">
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
            <input className="input" type="email" required dir="ltr" value={form.email} onChange={update('email')} />
          </div>
          <div>
            <label className="label">{t('common.phone')}</label>
            <input className="input" dir="ltr" value={form.phone} onChange={update('phone')} />
          </div>
          <div>
            <label className="label">{t('common.role')} *</label>
            <select className="input" value={form.role} onChange={update('role')}>
              {['BARBER', 'RECEPTIONIST', 'DEPUTY_MANAGER', 'BRANCH_MANAGER'].map((role) => (
                <option key={role} value={role}>{t(`roles.${role}`)}</option>
              ))}
            </select>
          </div>

          {form.role === 'BARBER' && (
            <>
              <div>
                <label className="label">{t('staff.commissionRate')} % *</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={form.defaultCommission}
                  onChange={update('defaultCommission')}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="label">{t('staff.specialties')}</label>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-2 rounded-lg border border-ink-200 dark:border-ink-700">
                  {services.map((service) => {
                    const selected = form.specialtyIds.includes(service.id);
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            specialtyIds: selected
                              ? f.specialtyIds.filter((id) => id !== service.id)
                              : [...f.specialtyIds, service.id],
                          }))
                        }
                        className={`badge border transition-colors ${
                          selected
                            ? 'bg-gold-500 text-ink-950 border-gold-500'
                            : 'border-ink-200 dark:border-ink-700 text-ink-600 dark:text-ink-300'
                        }`}
                      >
                        {pick(service)}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="label">{t('staff.bio')}</label>
                <textarea className="input min-h-[70px]" maxLength={500} value={form.bio} onChange={update('bio')} />
              </div>
            </>
          )}
        </form>
      </Modal>

      {/* ---------- commission ---------- */}
      <Modal
        open={Boolean(commissionModal)}
        onClose={() => setCommissionModal(null)}
        title={t('staff.setCommission')}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setCommissionModal(null)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={submitCommission} disabled={saving}>
              {saving && <Spinner />}
              {t('common.confirm')}
            </button>
          </>
        }
      >
        {commissionModal && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-ink-50 dark:bg-ink-800/50">
              <Avatar name={commissionModal.fullName} size="sm" />
              <div>
                <p className="font-semibold text-sm">
                  {lang === 'ar' ? commissionModal.fullNameAr || commissionModal.fullName : commissionModal.fullName}
                </p>
                <p className="text-xs text-ink-500">
                  {t('staff.current')}: {commissionModal.profile?.defaultCommission}%
                </p>
              </div>
            </div>

            <div>
              <label className="label">{t('staff.perService')}</label>
              <select
                className="input"
                value={commissionForm.serviceId}
                onChange={(e) => setCommissionForm((f) => ({ ...f, serviceId: e.target.value }))}
              >
                <option value="">{t('staff.baseRate')}</option>
                {services.map((service) => (
                  <option key={service.id} value={service.id}>{pick(service)}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="label">{t('staff.commissionRate')} % *</label>
              <input
                className="input"
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={commissionForm.percent}
                onChange={(e) => setCommissionForm((f) => ({ ...f, percent: e.target.value }))}
              />
            </div>

            <div>
              <label className="label">{t('common.notes')}</label>
              <input
                className="input"
                maxLength={255}
                value={commissionForm.note}
                onChange={(e) => setCommissionForm((f) => ({ ...f, note: e.target.value }))}
              />
            </div>

            <p className="text-xs text-amber-600 dark:text-amber-400">{t('staff.confirmCommission')}</p>
          </div>
        )}
      </Modal>

      {/* ---------- temporary password ---------- */}
      <Modal
        open={Boolean(tempPassword)}
        onClose={() => setTempPassword(null)}
        title={t('staff.temporaryPassword')}
        size="sm"
        footer={<button className="btn-primary" onClick={() => setTempPassword(null)}>{t('common.close')}</button>}
      >
        <p className="text-sm text-ink-600 dark:text-ink-300 mb-3">{t('staff.copyPassword')}</p>
        <div className="rounded-lg bg-ink-900 text-gold-400 font-mono text-lg px-4 py-3 text-center select-all" dir="ltr">
          {tempPassword}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirmedAction}
        message={confirmAction ? confirmMessages[confirmAction.type] : ''}
        danger={confirmAction?.type === 'delete' || confirmAction?.type === 'suspend'}
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
