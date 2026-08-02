import { useState } from 'react';
import { Contact, Plus, Search, Pencil, Trash2 } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Avatar, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Pagination, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatDate, formatNumber } from '../utils/format.js';

const EMPTY = { fullName: '', phone: '', email: '', notes: '' };

export default function Customers() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang } = useI18n();
  const { post, patch, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const { data, loading, error, reload } = useFetch('/customers', {
    params: { page, search: search || undefined },
  });

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [confirm, setConfirm] = useState(null);

  const customers = data?.items ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    try {
      if (modal.mode === 'create') {
        await post('/customers', {
          ...form,
          branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id,
        });
      } else {
        await patch(`/customers/${modal.customer.id}`, form);
      }
      showToast(t('common.saved'));
      setModal(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doDelete = async () => {
    try {
      await del(`/customers/${confirm.id}`, { headers: { 'X-Confirm-Action': 'true' } });
      showToast(t('common.saved'));
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('customers.title')} subtitle={t('customers.subtitle')}>
        {can(P.CUSTOMER_MANAGE) && (
          <button
            className="btn-primary"
            onClick={() => {
              setForm(EMPTY);
              setModal({ mode: 'create' });
            }}
          >
            <Plus size={17} />
            {t('customers.addCustomer')}
          </button>
        )}
      </PageHeader>

      <Card className="mb-4 !p-3">
        <div className="relative">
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
      </Card>

      {loading ? (
        <LoadingBlock rows={6} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : customers.length === 0 ? (
        <Card><EmptyState message={t('customers.noCustomers')} icon={Contact} /></Card>
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('common.name')}</th>
                  <th className="hidden sm:table-cell">{t('common.phone')}</th>
                  <th className="text-end">{t('customers.visits')}</th>
                  <th className="hidden lg:table-cell text-end">{t('nav.invoices')}</th>
                  <th className="hidden xl:table-cell">{t('common.date')}</th>
                  {can(P.CUSTOMER_MANAGE) && <th className="text-end">{t('common.actions')}</th>}
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={customer.fullName} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{customer.fullName}</p>
                          <p className="sm:hidden text-[11px] text-ink-500" dir="ltr">{customer.phone}</p>
                          {customer.email && (
                            <p className="hidden sm:block text-[11px] text-ink-500 truncate" dir="ltr">
                              {customer.email}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="hidden sm:table-cell text-sm" dir="ltr">{customer.phone}</td>
                    <td className="text-end font-bold tabular-nums">{formatNumber(customer.visits, lang)}</td>
                    <td className="hidden lg:table-cell text-end tabular-nums text-ink-500">
                      {formatNumber(customer._count?.invoices ?? 0, lang)}
                    </td>
                    <td className="hidden xl:table-cell text-xs text-ink-500">
                      {formatDate(customer.createdAt, lang)}
                    </td>
                    {can(P.CUSTOMER_MANAGE) && (
                      <td>
                        <div className="flex justify-end gap-0.5">
                          <button
                            className="btn-ghost !p-2 rounded-lg"
                            onClick={() => {
                              setForm({
                                fullName: customer.fullName,
                                phone: customer.phone,
                                email: customer.email ?? '',
                                notes: customer.notes ?? '',
                              });
                              setModal({ mode: 'edit', customer });
                            }}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className="btn-ghost !p-2 rounded-lg text-red-500"
                            onClick={() => setConfirm(customer)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    )}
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

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? t('customers.addCustomer') : t('common.edit')}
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
        <form onSubmit={save} className="space-y-4">
          <div>
            <label className="label">{t('common.name')} *</label>
            <input className="input" required minLength={2} value={form.fullName} onChange={update('fullName')} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('common.phone')} *</label>
              <input className="input" required dir="ltr" value={form.phone} onChange={update('phone')} />
            </div>
            <div>
              <label className="label">{t('common.email')}</label>
              <input className="input" type="email" dir="ltr" value={form.email} onChange={update('email')} />
            </div>
          </div>
          <div>
            <label className="label">{t('common.notes')}</label>
            <textarea className="input min-h-[70px]" maxLength={500} value={form.notes} onChange={update('notes')} />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={doDelete}
        message={`${t('common.delete')} — ${confirm?.fullName ?? ''}`}
        danger
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
