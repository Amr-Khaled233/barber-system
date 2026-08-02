import { useState } from 'react';
import { UserPlus, Check, X, Plus, Briefcase } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, EmptyState, LoadingBlock,
  ErrorBlock, Pagination, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatDate, fromNow } from '../utils/format.js';

const CONFIRM_HEADER = { headers: { 'X-Confirm-Action': 'true' } };
const TABS = ['PENDING', 'APPROVED', 'REJECTED'];

export default function JoinRequests() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang, pick } = useI18n();
  const { post, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [tab, setTab] = useState('PENDING');
  const [page, setPage] = useState(1);

  const { data, loading, error, reload } = useFetch('/join-requests', {
    params: { status: tab, page },
  });
  const { data: servicesData } = useFetch('/services');

  const [approveModal, setApproveModal] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [manualModal, setManualModal] = useState(false);
  const [tempPassword, setTempPassword] = useState(null);

  const [approveForm, setApproveForm] = useState({ role: 'BARBER', defaultCommission: 40, specialtyIds: [] });
  const [rejectReason, setRejectReason] = useState('');
  const [manualForm, setManualForm] = useState({ fullName: '', email: '', phone: '', yearsExp: 0, message: '' });

  const requests = data?.items ?? [];
  const services = servicesData?.services ?? [];

  const doApprove = async () => {
    try {
      const result = await post(
        `/join-requests/${approveModal.id}/approve`,
        {
          role: approveForm.role,
          defaultCommission: Number(approveForm.defaultCommission),
          specialtyIds: approveForm.specialtyIds,
          confirm: true,
        },
        CONFIRM_HEADER,
      );
      setApproveModal(null);
      if (result.temporaryPassword) setTempPassword(result.temporaryPassword);
      else showToast(t('joinRequests.approvedOk'));
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doReject = async () => {
    try {
      await post(
        `/join-requests/${rejectModal.id}/reject`,
        { reason: rejectReason || undefined, confirm: true },
        CONFIRM_HEADER,
      );
      showToast(t('joinRequests.rejectedOk'));
      setRejectModal(null);
      setRejectReason('');
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doManualAdd = async (e) => {
    e.preventDefault();
    try {
      await post('/join-requests', {
        ...manualForm,
        yearsExp: Number(manualForm.yearsExp) || 0,
        branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id,
      });
      showToast(t('common.saved'));
      setManualModal(false);
      setManualForm({ fullName: '', email: '', phone: '', yearsExp: 0, message: '' });
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('joinRequests.title')} subtitle={t('joinRequests.subtitle')}>
        {can(P.JOIN_REVIEW) && (
          <button className="btn-secondary" onClick={() => setManualModal(true)}>
            <Plus size={17} />
            {t('joinRequests.addManually')}
          </button>
        )}
      </PageHeader>

      {/* ---------- tabs ---------- */}
      <div className="flex gap-1 mb-4 p-1 rounded-xl bg-ink-100 dark:bg-ink-800/60 w-fit max-w-full overflow-x-auto">
        {TABS.map((status) => (
          <button
            key={status}
            onClick={() => {
              setTab(status);
              setPage(1);
            }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
              tab === status
                ? 'bg-white dark:bg-ink-900 text-ink-900 dark:text-ink-50 shadow-sm'
                : 'text-ink-500 hover:text-ink-700 dark:hover:text-ink-200'
            }`}
          >
            {t(`joinRequests.${status.toLowerCase()}`)}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingBlock rows={4} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : requests.length === 0 ? (
        <Card><EmptyState message={t('joinRequests.noRequests')} icon={UserPlus} /></Card>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {requests.map((request) => (
            <Card key={request.id} className="flex flex-col">
              <div className="flex items-start gap-3 mb-3">
                <Avatar name={request.fullName} size="md" />
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold truncate">{request.fullName}</h3>
                  <p className="text-[11px] text-ink-500 truncate" dir="ltr">{request.email}</p>
                  {request.phone && (
                    <p className="text-[11px] text-ink-500" dir="ltr">{request.phone}</p>
                  )}
                </div>
                <Badge status={request.status}>{t(`joinRequests.${request.status.toLowerCase()}`)}</Badge>
              </div>

              <div className="flex flex-wrap gap-2 mb-3">
                <span className="badge bg-ink-100 dark:bg-ink-800 text-ink-600 dark:text-ink-300">
                  <Briefcase size={12} />
                  {t('joinRequests.years', { count: request.yearsExp ?? 0 })}
                </span>
                <span className="badge bg-ink-100 dark:bg-ink-800 text-ink-600 dark:text-ink-300">
                  {pick(request.branch)}
                </span>
              </div>

              {request.message && (
                <p className="text-sm text-ink-600 dark:text-ink-300 mb-3 line-clamp-3">
                  {request.message}
                </p>
              )}

              <p className="text-[11px] text-ink-400 mb-3">
                {t('joinRequests.appliedOn')} {formatDate(request.createdAt, lang)} · {fromNow(request.createdAt, lang)}
              </p>

              {request.status === 'REJECTED' && request.rejectReason && (
                <p className="text-xs text-red-600 dark:text-red-400 mb-3">{request.rejectReason}</p>
              )}

              {request.status === 'PENDING' && can(P.JOIN_REVIEW) && (
                <div className="flex gap-2 mt-auto pt-3 border-t border-ink-100 dark:border-ink-800">
                  <button
                    className="btn-primary btn-sm flex-1"
                    onClick={() => {
                      setApproveForm({ role: 'BARBER', defaultCommission: 40, specialtyIds: [] });
                      setApproveModal(request);
                    }}
                  >
                    <Check size={15} />
                    {t('joinRequests.approve')}
                  </button>
                  <button
                    className="btn-danger btn-sm flex-1"
                    onClick={() => {
                      setRejectReason('');
                      setRejectModal(request);
                    }}
                  >
                    <X size={15} />
                    {t('joinRequests.reject')}
                  </button>
                </div>
              )}

              {request.reviewedBy && (
                <p className="text-[11px] text-ink-400 mt-auto pt-2">
                  {t('joinRequests.reviewedBy')}{' '}
                  {lang === 'ar'
                    ? request.reviewedBy.fullNameAr || request.reviewedBy.fullName
                    : request.reviewedBy.fullName}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      <Pagination meta={data?.meta} onChange={setPage} />

      {/* ---------- approve ---------- */}
      <Modal
        open={Boolean(approveModal)}
        onClose={() => setApproveModal(null)}
        title={t('joinRequests.approveTitle')}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setApproveModal(null)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={doApprove} disabled={saving}>
              {saving && <Spinner />}
              {t('joinRequests.approve')}
            </button>
          </>
        }
      >
        {approveModal && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-ink-50 dark:bg-ink-800/50">
              <Avatar name={approveModal.fullName} size="sm" />
              <div className="min-w-0">
                <p className="font-semibold text-sm truncate">{approveModal.fullName}</p>
                <p className="text-xs text-ink-500 truncate" dir="ltr">{approveModal.email}</p>
              </div>
            </div>

            <div>
              <label className="label">{t('joinRequests.setRole')}</label>
              <select
                className="input"
                value={approveForm.role}
                onChange={(e) => setApproveForm((f) => ({ ...f, role: e.target.value }))}
              >
                {['BARBER', 'RECEPTIONIST', 'DEPUTY_MANAGER'].map((role) => (
                  <option key={role} value={role}>{t(`roles.${role}`)}</option>
                ))}
              </select>
            </div>

            {approveForm.role === 'BARBER' && (
              <>
                <div>
                  <label className="label">{t('joinRequests.setCommission')}</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={approveForm.defaultCommission}
                    onChange={(e) => setApproveForm((f) => ({ ...f, defaultCommission: e.target.value }))}
                  />
                </div>

                <div>
                  <label className="label">{t('staff.specialties')}</label>
                  <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-2 rounded-lg border border-ink-200 dark:border-ink-700">
                    {services.map((service) => {
                      const selected = approveForm.specialtyIds.includes(service.id);
                      return (
                        <button
                          key={service.id}
                          type="button"
                          onClick={() =>
                            setApproveForm((f) => ({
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
              </>
            )}

            <p className="text-xs text-amber-600 dark:text-amber-400">{t('joinRequests.confirmApprove')}</p>
          </div>
        )}
      </Modal>

      {/* ---------- reject ---------- */}
      <Modal
        open={Boolean(rejectModal)}
        onClose={() => setRejectModal(null)}
        title={t('joinRequests.rejectTitle')}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setRejectModal(null)}>{t('common.cancel')}</button>
            <button className="btn-danger" onClick={doReject} disabled={saving}>
              {saving && <Spinner />}
              {t('joinRequests.reject')}
            </button>
          </>
        }
      >
        <p className="text-sm mb-3">{t('joinRequests.confirmReject')}</p>
        <label className="label">{t('joinRequests.rejectReason')}</label>
        <textarea
          className="input min-h-[80px]"
          maxLength={255}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
        />
      </Modal>

      {/* ---------- manual add ---------- */}
      <Modal
        open={manualModal}
        onClose={() => setManualModal(false)}
        title={t('joinRequests.addManually')}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setManualModal(false)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={doManualAdd} disabled={saving}>
              {saving && <Spinner />}
              {t('common.create')}
            </button>
          </>
        }
      >
        <form onSubmit={doManualAdd} className="space-y-4">
          <div>
            <label className="label">{t('common.name')} *</label>
            <input
              className="input"
              required
              minLength={3}
              value={manualForm.fullName}
              onChange={(e) => setManualForm((f) => ({ ...f, fullName: e.target.value }))}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('common.email')} *</label>
              <input
                className="input"
                type="email"
                required
                dir="ltr"
                value={manualForm.email}
                onChange={(e) => setManualForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">{t('common.phone')}</label>
              <input
                className="input"
                dir="ltr"
                value={manualForm.phone}
                onChange={(e) => setManualForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className="label">{t('auth.yearsExp')}</label>
            <input
              className="input"
              type="number"
              min={0}
              max={60}
              value={manualForm.yearsExp}
              onChange={(e) => setManualForm((f) => ({ ...f, yearsExp: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">{t('common.notes')}</label>
            <textarea
              className="input min-h-[70px]"
              maxLength={500}
              value={manualForm.message}
              onChange={(e) => setManualForm((f) => ({ ...f, message: e.target.value }))}
            />
          </div>
        </form>
      </Modal>

      {/* ---------- temp password ---------- */}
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

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
