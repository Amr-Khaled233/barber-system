import { useState, useMemo } from 'react';
import { Receipt, Plus, Undo2, Eye, Trash2, Check } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Pagination, DateRangeFilter, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { formatMoney, formatDateTime, dayjs } from '../utils/format.js';

const CONFIRM = { headers: { 'X-Confirm-Action': 'true' } };

export default function Invoices() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, lang, pick } = useI18n();
  const { post, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ preset: 'month', from: '', to: '' });

  const params = {
    page,
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
    ...(range.preset === 'today' ? { from: dayjs().format('YYYY-MM-DD') } : {}),
    ...(range.preset === 'month' && !range.from
      ? { from: dayjs().startOf('month').format('YYYY-MM-DD') }
      : {}),
  };

  const { data, loading, error, reload } = useFetch('/invoices', { params });
  const { data: barbersData } = useFetch('/barbers');
  const { data: servicesData } = useFetch('/services');

  const [modal, setModal] = useState(false);
  const [detail, setDetail] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [form, setForm] = useState({
    barberId: '',
    customerName: '',
    customerPhone: '',
    paymentMethod: 'CASH',
    discount: 0,
    items: [],
  });

  const invoices = data?.items ?? [];
  const barbers = (barbersData?.barbers ?? []).filter((b) => b.isActive);
  const services = servicesData?.services ?? [];
  const canSeeCommission = can(P.REPORT_COMMISSION);

  const money = (v) => formatMoney(v, lang);

  const subtotal = useMemo(
    () => form.items.reduce((s, i) => s + Number(i.unitPrice) * Number(i.quantity), 0),
    [form.items],
  );
  const total = Math.max(0, subtotal - Number(form.discount || 0));

  const addService = (serviceId) => {
    const service = services.find((s) => s.id === serviceId);
    if (!service) return;
    setForm((f) => ({
      ...f,
      items: [
        ...f.items,
        {
          serviceId: service.id,
          name: service.name,
          nameAr: service.nameAr,
          unitPrice: service.price,
          quantity: 1,
          // Defaults to the invoice's barber; can be pointed at another one
          // when two people worked on the same customer.
          barberId: '',
        },
      ],
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.barberId) {
      showToast(t('invoices.pickBarberFirst'), 'error');
      return;
    }
    if (!form.items.length) {
      showToast(t('invoices.pickServices'), 'error');
      return;
    }
    try {
      await post('/invoices', {
        branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id,
        barberId: form.barberId,
        customerName: form.customerName || undefined,
        customerPhone: form.customerPhone || undefined,
        paymentMethod: form.paymentMethod,
        discount: Number(form.discount) || 0,
        items: form.items.map((i) => ({
          serviceId: i.serviceId,
          quantity: Number(i.quantity),
          unitPrice: Number(i.unitPrice),
          barberId: i.barberId || undefined,
        })),
      });
      showToast(t('invoices.createdOk'));
      setModal(false);
      setForm({
        barberId: '', customerName: '', customerPhone: '',
        paymentMethod: 'CASH', discount: 0, items: [],
      });
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doRefund = async () => {
    try {
      await post(`/invoices/${confirm.id}/refund`, { confirm: true }, CONFIRM);
      showToast(t('common.saved'));
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const barberName = (b) => (lang === 'ar' ? b?.fullNameAr || b?.fullName : b?.fullName) ?? '—';

  return (
    <>
      <PageHeader title={t('invoices.title')} subtitle={t('invoices.subtitle')}>
        {can(P.INVOICE_CREATE) && (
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
        <div className={`grid gap-3 sm:gap-4 mb-4 ${canSeeCommission ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <StatCard label={t('reports.totalRevenue')} value={money(data.totals.revenue)} icon={Receipt} accent="gold" />
          {canSeeCommission && (
            <StatCard label={t('reports.totalCommission')} value={money(data.totals.commission)} accent="violet" />
          )}
        </div>
      )}

      {loading ? (
        <LoadingBlock rows={6} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : invoices.length === 0 ? (
        <Card>
          <EmptyState message={t('invoices.noInvoices')} icon={Receipt} />
        </Card>
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('invoices.invoiceNumber')}</th>
                  <th>{t('invoices.barber')}</th>
                  <th className="hidden lg:table-cell">{t('invoices.customer')}</th>
                  <th className="text-end">{t('invoices.total')}</th>
                  {canSeeCommission && (
                    <th className="hidden sm:table-cell text-end">{t('invoices.commission')}</th>
                  )}
                  <th className="hidden xl:table-cell">{t('common.date')}</th>
                  <th className="text-center">{t('common.status')}</th>
                  <th className="text-center">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <p className="font-bold text-sm" dir="ltr">{invoice.invoiceNumber}</p>
                      <p className="text-[10px] text-ink-500">
                        {t(`invoices.${invoice.paymentMethod}`)}
                      </p>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: invoice.barber?.color ?? '#C9A227' }}
                        />
                        <span className="text-sm truncate max-w-[130px]">
                          {barberName(invoice.barber)}
                        </span>
                      </div>
                    </td>
                    <td className="hidden lg:table-cell text-sm">
                      {invoice.customerName ?? '—'}
                    </td>
                    <td className="text-end font-bold tabular-nums">{money(invoice.total)}</td>
                    {canSeeCommission && (
                      <td className="hidden sm:table-cell text-end tabular-nums text-gold-600 dark:text-gold-400">
                        {money(invoice.commissionTotal)}
                      </td>
                    )}
                    <td className="hidden xl:table-cell text-xs text-ink-500">
                      {formatDateTime(invoice.paidAt, lang)}
                    </td>
                    <td className="text-center">
                      <Badge status={invoice.status}>{t(`invoices.status${invoice.status}`)}</Badge>
                    </td>
                    <td>
                      <div className="flex justify-center gap-0.5">
                        <button className="btn-ghost !p-2 rounded-lg" onClick={() => setDetail(invoice)}>
                          <Eye size={15} />
                        </button>
                        {can(P.INVOICE_REFUND) && invoice.status === 'PAID' && (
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

      {/* ================= new invoice ================= */}
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('invoices.newInvoice')}
        size="lg"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal(false)}>
              {t('common.cancel')}
            </button>
            <button className="btn-primary" onClick={submit} disabled={saving}>
              {saving ? <Spinner /> : <Check size={16} />}
              {money(total)}
            </button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-5">
          {/* ---- who did the cut: the whole point of the screen ---- */}
          <div>
            <label className="label">{t('invoices.whoCut')} *</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {barbers.map((barber) => {
                const selected = form.barberId === barber.id;
                return (
                  <button
                    key={barber.id}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, barberId: barber.id }))}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-start transition-colors ${
                      selected
                        ? 'border-gold-500 bg-gold-50 dark:bg-gold-500/10'
                        : 'border-ink-200 dark:border-ink-700 hover:border-ink-300'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded-full grid place-items-center text-[10px] font-bold text-white shrink-0"
                      style={{ background: barber.color ?? '#C9A227' }}
                    >
                      {barber.fullName.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="text-sm font-medium truncate">{barberName(barber)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ---- services ---- */}
          <div>
            <label className="label">{t('invoices.items')} *</label>
            <select
              className="input mb-2"
              value=""
              onChange={(e) => e.target.value && addService(e.target.value)}
            >
              <option value="">+ {t('invoices.addItem')}</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {pick(s)} — {money(s.price)}
                </option>
              ))}
            </select>

            {form.items.length > 0 && (
              <div className="space-y-2">
                {form.items.map((item, index) => (
                  <div
                    key={index}
                    className="rounded-lg bg-ink-50 dark:bg-ink-800/50 p-2.5 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex-1 text-sm font-medium truncate">{pick(item)}</span>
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
                        onClick={() =>
                          setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== index) }))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    {/* Optional per-line barber, for a split ticket. */}
                    <select
                      className="input !py-1.5 text-xs"
                      value={item.barberId}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((it, i) =>
                            i === index ? { ...it, barberId: e.target.value } : it,
                          ),
                        }))
                      }
                    >
                      <option value="">{t('invoices.splitHint')}</option>
                      {barbers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {barberName(b)}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ---- customer + payment ---- */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">
                {t('invoices.customerName')}{' '}
                <span className="normal-case font-normal">({t('common.optional')})</span>
              </label>
              <input
                className="input"
                value={form.customerName}
                onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
              />
            </div>
            <div>
              <label className="label">
                {t('invoices.customerPhone')}{' '}
                <span className="normal-case font-normal">({t('common.optional')})</span>
              </label>
              <input
                className="input"
                dir="ltr"
                value={form.customerPhone}
                onChange={(e) => setForm((f) => ({ ...f, customerPhone: e.target.value }))}
              />
            </div>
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
              <label className="label">{t('invoices.paymentMethod')}</label>
              <select
                className="input"
                value={form.paymentMethod}
                onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))}
              >
                {['CASH', 'CARD', 'TRANSFER', 'WALLET'].map((m) => (
                  <option key={m} value={m}>
                    {t(`invoices.${m}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-lg bg-ink-50 dark:bg-ink-800/50 p-3 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-500">{t('invoices.subtotal')}</span>
              <span className="tabular-nums">{money(subtotal)}</span>
            </div>
            {Number(form.discount) > 0 && (
              <div className="flex justify-between">
                <span className="text-ink-500">{t('invoices.discount')}</span>
                <span className="tabular-nums">− {money(form.discount)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-lg pt-1.5 border-t border-ink-200 dark:border-ink-700">
              <span>{t('invoices.total')}</span>
              <span className="tabular-nums text-gold-600 dark:text-gold-400">{money(total)}</span>
            </div>
          </div>
        </form>
      </Modal>

      {/* ================= detail ================= */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.invoiceNumber ?? ''}
        footer={
          <button className="btn-secondary" onClick={() => setDetail(null)}>
            {t('common.close')}
          </button>
        }
      >
        {detail && (
          <div className="space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs text-ink-500">{t('invoices.barber')}</p>
                <p className="font-semibold">{barberName(detail.barber)}</p>
                {detail.customerName && (
                  <p className="text-xs text-ink-500 mt-1">
                    {t('invoices.customer')}: {detail.customerName}
                  </p>
                )}
              </div>
              <Badge status={detail.status}>{t(`invoices.status${detail.status}`)}</Badge>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('services.title')}</th>
                    <th className="text-center">{t('invoices.quantity')}</th>
                    <th className="text-end">{t('invoices.total')}</th>
                    {canSeeCommission && <th className="text-end">{t('invoices.commission')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {detail.items?.map((item) => (
                    <tr key={item.id}>
                      <td className="text-sm">
                        {lang === 'ar' ? item.nameAr || item.name : item.name}
                        {item.barber && item.barber.id !== detail.barber?.id && (
                          <span className="block text-[10px] text-ink-400">
                            {barberName(item.barber)}
                          </span>
                        )}
                      </td>
                      <td className="text-center tabular-nums">{item.quantity}</td>
                      <td className="text-end tabular-nums">{money(item.lineTotal)}</td>
                      {canSeeCommission && (
                        <td className="text-end tabular-nums text-gold-600 dark:text-gold-400">
                          {money(item.commissionAmount)}
                          <span className="text-[10px] text-ink-400 ms-1">
                            ({item.commissionPercent}%)
                          </span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-lg bg-ink-50 dark:bg-ink-800/50 p-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-500">{t('invoices.subtotal')}</span>
                <span className="tabular-nums">{money(detail.subtotal)}</span>
              </div>
              {detail.discount > 0 && (
                <div className="flex justify-between">
                  <span className="text-ink-500">{t('invoices.discount')}</span>
                  <span className="tabular-nums">− {money(detail.discount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base pt-1.5 border-t border-ink-200 dark:border-ink-700">
                <span>{t('invoices.total')}</span>
                <span className="tabular-nums">{money(detail.total)}</span>
              </div>
              {canSeeCommission && (
                <>
                  <div className="flex justify-between text-xs pt-1">
                    <span className="text-ink-500">{t('invoices.commission')}</span>
                    <span className="tabular-nums text-gold-600 dark:text-gold-400">
                      {money(detail.commissionTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-ink-500">{t('invoices.shopShare')}</span>
                    <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                      {money(detail.shopTotal)}
                    </span>
                  </div>
                </>
              )}
              {detail.createdBy && (
                <p className="text-[11px] text-ink-400 pt-1">
                  {t('invoices.createdBy')}: {detail.createdBy.fullName}
                </p>
              )}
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
