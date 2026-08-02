import { useState } from 'react';
import { Receipt, Plus, Trash2, Undo2, Eye } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Avatar, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Pagination, DateRangeFilter, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { formatMoney, formatDateTime, dayjs } from '../utils/format.js';

export default function Invoices() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang, pick } = useI18n();
  const { post, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ preset: 'month', from: '', to: '' });

  const { data, loading, error, reload } = useFetch('/invoices', {
    params: {
      page,
      from: range.from || undefined,
      to: range.to || undefined,
      ...(range.preset === 'month' && !range.from
        ? { from: dayjs().startOf('month').format('YYYY-MM-DD') }
        : {}),
    },
  });
  const { data: staffData } = useFetch('/staff', { params: { role: 'BARBER', pageSize: 100 } });
  const { data: servicesData } = useFetch('/services');
  const { data: customersData } = useFetch('/customers', { params: { pageSize: 200 } });

  const [modal, setModal] = useState(false);
  const [detail, setDetail] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [form, setForm] = useState({
    barberId: '', customerId: '', paymentMethod: 'CASH', discount: 0, tax: 0, items: [],
  });

  const invoices = data?.items ?? [];
  const barbers = (staffData?.items ?? []).filter((s) => s.role === 'BARBER' && s.status === 'ACTIVE');
  const services = servicesData?.services ?? [];
  const customers = customersData?.items ?? [];

  const money = (v) => formatMoney(v, lang);

  const addItem = (serviceId) => {
    const service = services.find((s) => s.id === serviceId);
    if (!service) return;
    setForm((f) => ({
      ...f,
      items: [...f.items, { serviceId: service.id, name: service.name, unitPrice: service.price, quantity: 1 }],
    }));
  };

  const removeItem = (index) =>
    setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== index) }));

  const subtotal = form.items.reduce((sum, i) => sum + Number(i.unitPrice) * Number(i.quantity), 0);
  const total = subtotal - Number(form.discount || 0) + Number(form.tax || 0);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.items.length) {
      showToast(t('invoices.addItem'), 'error');
      return;
    }
    try {
      await post('/invoices', {
        branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id,
        barberId: form.barberId,
        customerId: form.customerId || undefined,
        paymentMethod: form.paymentMethod,
        discount: Number(form.discount) || 0,
        tax: Number(form.tax) || 0,
        items: form.items.map((i) => ({
          serviceId: i.serviceId,
          quantity: Number(i.quantity),
          unitPrice: Number(i.unitPrice),
        })),
      });
      showToast(t('invoices.createdOk'));
      setModal(false);
      setForm({ barberId: '', customerId: '', paymentMethod: 'CASH', discount: 0, tax: 0, items: [] });
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doRefund = async () => {
    try {
      await post(`/invoices/${confirm.id}/refund`, { confirm: true }, { headers: { 'X-Confirm-Action': 'true' } });
      showToast(t('common.saved'));
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('invoices.title')} subtitle={t('invoices.subtitle')}>
        {can(P.INVOICE_MANAGE) && (
          <button className="btn-primary" onClick={() => setModal(true)}>
            <Plus size={17} />
            {t('invoices.newInvoice')}
          </button>
        )}
      </PageHeader>

      <Card className="mb-4 !p-3">
        <DateRangeFilter
          value={range}
          onChange={(next) => {
            setRange(next);
            setPage(1);
          }}
        />
      </Card>

      {data?.totals && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-4">
          <StatCard label={t('reports.totalRevenue')} value={money(data.totals.revenue)} icon={Receipt} accent="gold" />
          <StatCard label={t('reports.totalCommission')} value={money(data.totals.commission)} accent="violet" />
        </div>
      )}

      {loading ? (
        <LoadingBlock rows={6} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : invoices.length === 0 ? (
        <Card><EmptyState message={t('invoices.noInvoices')} icon={Receipt} /></Card>
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('invoices.invoiceNumber')}</th>
                  <th className="hidden md:table-cell">{t('appointments.barber')}</th>
                  <th className="hidden lg:table-cell">{t('appointments.customer')}</th>
                  <th className="text-end">{t('invoices.total')}</th>
                  <th className="hidden sm:table-cell text-end">{t('invoices.commission')}</th>
                  <th className="hidden xl:table-cell">{t('common.date')}</th>
                  <th>{t('common.status')}</th>
                  <th className="text-end">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <p className="font-bold text-sm" dir="ltr">{invoice.invoiceNumber}</p>
                      <p className="text-[10px] text-ink-500">{t(`invoices.${invoice.paymentMethod}`)}</p>
                    </td>
                    <td className="hidden md:table-cell">
                      <div className="flex items-center gap-2">
                        <Avatar name={invoice.barber?.fullName} size="xs" />
                        <span className="text-sm truncate max-w-[120px]">
                          {lang === 'ar'
                            ? invoice.barber?.fullNameAr || invoice.barber?.fullName
                            : invoice.barber?.fullName}
                        </span>
                      </div>
                    </td>
                    <td className="hidden lg:table-cell text-sm">{invoice.customer?.fullName ?? '—'}</td>
                    <td className="text-end font-bold tabular-nums">{money(invoice.total)}</td>
                    <td className="hidden sm:table-cell text-end tabular-nums text-gold-600 dark:text-gold-400">
                      {money(invoice.commissionTotal)}
                    </td>
                    <td className="hidden xl:table-cell text-xs text-ink-500">
                      {formatDateTime(invoice.paidAt, lang)}
                    </td>
                    <td>
                      <Badge status={invoice.status}>{t(`invoices.status${invoice.status}`)}</Badge>
                    </td>
                    <td>
                      <div className="flex justify-end gap-0.5">
                        <button className="btn-ghost !p-2 rounded-lg" onClick={() => setDetail(invoice)}>
                          <Eye size={15} />
                        </button>
                        {can(P.INVOICE_MANAGE) && invoice.status === 'PAID' && (
                          <button
                            className="btn-ghost !p-2 rounded-lg text-orange-500"
                            onClick={() => setConfirm(invoice)}
                            title={t('invoices.refund')}
                          >
                            <Undo2 size={15} />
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

      {/* ---------- create invoice ---------- */}
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('invoices.newInvoice')}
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
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('appointments.barber')} *</label>
              <select
                className="input"
                required
                value={form.barberId}
                onChange={(e) => setForm((f) => ({ ...f, barberId: e.target.value }))}
              >
                <option value="">—</option>
                {barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'ar' ? b.fullNameAr || b.fullName : b.fullName} ({b.profile?.defaultCommission}%)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{t('appointments.customer')}</label>
              <select
                className="input"
                value={form.customerId}
                onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}
              >
                <option value="">—</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.fullName} — {c.phone}</option>
                ))}
              </select>
            </div>
          </div>

          {/* items */}
          <div>
            <label className="label">{t('invoices.items')} *</label>
            <select className="input mb-2" value="" onChange={(e) => e.target.value && addItem(e.target.value)}>
              <option value="">+ {t('invoices.addItem')}</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>{pick(s)} — {money(s.price)}</option>
              ))}
            </select>

            {form.items.length > 0 && (
              <div className="space-y-2">
                {form.items.map((item, index) => {
                  const service = services.find((s) => s.id === item.serviceId);
                  return (
                    <div key={index} className="flex items-center gap-2 p-2 rounded-lg bg-ink-50 dark:bg-ink-800/50">
                      <span className="flex-1 text-sm font-medium truncate">{pick(service ?? item)}</span>
                      <input
                        className="input !w-16 !py-1.5 text-center text-sm"
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            items: f.items.map((it, i) =>
                              i === index ? { ...it, quantity: e.target.value } : it,
                            ),
                          }))
                        }
                      />
                      <input
                        className="input !w-24 !py-1.5 text-center text-sm"
                        type="number"
                        min={0}
                        step="0.5"
                        value={item.unitPrice}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            items: f.items.map((it, i) =>
                              i === index ? { ...it, unitPrice: e.target.value } : it,
                            ),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="btn-ghost !p-1.5 rounded-lg text-red-500"
                        onClick={() => removeItem(index)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="label">{t('invoices.discount')}</label>
              <input
                className="input"
                type="number"
                min={0}
                step="0.5"
                value={form.discount}
                onChange={(e) => setForm((f) => ({ ...f, discount: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">{t('invoices.tax')}</label>
              <input
                className="input"
                type="number"
                min={0}
                step="0.5"
                value={form.tax}
                onChange={(e) => setForm((f) => ({ ...f, tax: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">{t('invoices.paymentMethod')}</label>
              <select
                className="input"
                value={form.paymentMethod}
                onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))}
              >
                {['CASH', 'CARD', 'TRANSFER', 'WALLET'].map((method) => (
                  <option key={method} value={method}>{t(`invoices.${method}`)}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-lg bg-ink-50 dark:bg-ink-800/50 p-3 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-500">{t('invoices.subtotal')}</span>
              <span className="tabular-nums">{money(subtotal)}</span>
            </div>
            <div className="flex justify-between font-bold text-base pt-1.5 border-t border-ink-200 dark:border-ink-700">
              <span>{t('invoices.total')}</span>
              <span className="tabular-nums text-gold-600 dark:text-gold-400">{money(total)}</span>
            </div>
          </div>
        </form>
      </Modal>

      {/* ---------- invoice detail ---------- */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.invoiceNumber ?? ''}
        footer={<button className="btn-secondary" onClick={() => setDetail(null)}>{t('common.close')}</button>}
      >
        {detail && (
          <div className="space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs text-ink-500">{t('appointments.barber')}</p>
                <p className="font-semibold">
                  {lang === 'ar'
                    ? detail.barber?.fullNameAr || detail.barber?.fullName
                    : detail.barber?.fullName}
                </p>
              </div>
              <Badge status={detail.status}>{t(`invoices.status${detail.status}`)}</Badge>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('earnings.service')}</th>
                    <th className="text-end">{t('invoices.quantity')}</th>
                    <th className="text-end">{t('invoices.total')}</th>
                    <th className="text-end">{t('invoices.commission')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.items?.map((item) => (
                    <tr key={item.id}>
                      <td className="text-sm">{lang === 'ar' ? item.nameAr || item.name : item.name}</td>
                      <td className="text-end tabular-nums">{item.quantity}</td>
                      <td className="text-end tabular-nums">{money(item.lineTotal)}</td>
                      <td className="text-end tabular-nums text-gold-600 dark:text-gold-400">
                        {money(item.commissionAmount)}
                        <span className="text-[10px] text-ink-400 ms-1">({item.commissionPercent}%)</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-lg bg-ink-50 dark:bg-ink-800/50 p-3 space-y-1.5 text-sm">
              {[
                [t('invoices.subtotal'), detail.subtotal],
                [t('invoices.discount'), -detail.discount],
                [t('invoices.tax'), detail.tax],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between">
                  <span className="text-ink-500">{label}</span>
                  <span className="tabular-nums">{money(value)}</span>
                </div>
              ))}
              <div className="flex justify-between font-bold text-base pt-1.5 border-t border-ink-200 dark:border-ink-700">
                <span>{t('invoices.total')}</span>
                <span className="tabular-nums">{money(detail.total)}</span>
              </div>
              <div className="flex justify-between text-xs pt-1">
                <span className="text-ink-500">{t('invoices.commission')}</span>
                <span className="tabular-nums text-gold-600 dark:text-gold-400">{money(detail.commissionTotal)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-ink-500">{t('invoices.shopShare')}</span>
                <span className="tabular-nums text-emerald-600 dark:text-emerald-400">{money(detail.shopTotal)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={doRefund}
        message={t('invoices.confirmRefund')}
        danger
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
