import { useState, useMemo } from 'react';
import { Receipt, Plus, Undo2, Eye, Check, Minus, RotateCcw } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Pagination, DateRangeFilter, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { formatMoney, formatDateTime, dayjs, avatarColor, initials } from '../utils/format.js';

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
  const [barberId, setBarberId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  // serviceId -> quantity
  const [picked, setPicked] = useState({});
  // null = charge the list price; a number = the amount actually taken.
  const [charged, setCharged] = useState(null);

  const invoices = data?.items ?? [];
  const barbers = (barbersData?.barbers ?? []).filter((b) => b.isActive);
  const services = servicesData?.services ?? [];
  const canSeeCommission = can(P.REPORT_COMMISSION);

  const money = (v) => formatMoney(v, lang);
  const barberName = (b) => (lang === 'ar' ? b?.fullNameAr || b?.fullName : b?.fullName) ?? '—';

  const total = useMemo(
    () =>
      Object.entries(picked).reduce((sum, [id, qty]) => {
        const service = services.find((s) => s.id === id);
        return sum + (service ? service.price * qty : 0);
      }, 0),
    [picked, services],
  );

  const payable = charged === null || charged === '' ? total : Number(charged);
  const discount = Math.round((total - payable) * 100) / 100;

  const toggleService = (id) =>
    setPicked((p) => {
      if (p[id]) {
        const { [id]: _dropped, ...rest } = p;
        return rest;
      }
      return { ...p, [id]: 1 };
    });

  const bumpQty = (id, delta) =>
    setPicked((p) => {
      const next = (p[id] ?? 0) + delta;
      if (next < 1) {
        const { [id]: _dropped, ...rest } = p;
        return rest;
      }
      return { ...p, [id]: next };
    });

  const resetForm = () => {
    setBarberId('');
    setPicked({});
    setPaymentMethod('CASH');
    setCharged(null);
  };

  const submit = async (e) => {
    e?.preventDefault();
    if (!barberId) {
      showToast(t('invoices.pickBarberFirst'), 'error');
      return;
    }
    if (!Object.keys(picked).length) {
      showToast(t('invoices.pickServices'), 'error');
      return;
    }
    if (payable > total) {
      showToast(t('invoices.discountTooBig'), 'error');
      return;
    }
    try {
      await post('/invoices', {
        branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id,
        barberId,
        paymentMethod,
        ...(discount > 0 ? { total: payable } : {}),
        items: Object.entries(picked).map(([serviceId, quantity]) => ({ serviceId, quantity })),
      });
      showToast(t('invoices.createdOk'));
      setModal(false);
      resetForm();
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
                  <th>{t('invoices.total')}</th>
                  {canSeeCommission && <th>{t('invoices.commission')}</th>}
                  <th>{t('invoices.paymentMethod')}</th>
                  <th>{t('common.date')}</th>
                  <th>{t('common.status')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="font-bold text-sm" dir="ltr">{invoice.invoiceNumber}</td>
                    <td className="text-sm">{barberName(invoice.barber)}</td>
                    <td className="font-bold tabular-nums">{money(invoice.total)}</td>
                    {canSeeCommission && (
                      <td className="tabular-nums text-gold-600 dark:text-gold-400">
                        {money(invoice.commissionTotal)}
                      </td>
                    )}
                    <td className="text-sm">
                      {t(`invoices.${invoice.paymentMethod}`)}
                    </td>
                    <td className="text-xs text-ink-500">
                      {formatDateTime(invoice.paidAt, lang)}
                    </td>
                    <td>
                      <Badge status={invoice.status}>{t(`invoices.status${invoice.status}`)}</Badge>
                    </td>
                    <td>
                      <div className="flex gap-0.5">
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
        onClose={() => {
          setModal(false);
          resetForm();
        }}
        title={t('invoices.newInvoice')}
        size="lg"
        footer={
          <>
            <button
              className="btn-secondary"
              onClick={() => {
                setModal(false);
                resetForm();
              }}
            >
              {t('common.cancel')}
            </button>
            <button className="btn-primary" onClick={submit} disabled={saving}>
              {saving ? <Spinner /> : <Check size={16} />}
              {money(payable)}
            </button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-5">
          {/* ---- who did the cut ---- */}
          <div>
            <label className="label">{t('invoices.whoCut')} *</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {barbers.map((barber) => {
                const selected = barberId === barber.id;
                return (
                  <button
                    key={barber.id}
                    type="button"
                    onClick={() => setBarberId(barber.id)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-start transition-colors ${
                      selected
                        ? 'border-gold-500 bg-gold-50 dark:bg-gold-500/10'
                        : 'border-ink-200 dark:border-ink-700 hover:border-ink-300'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-full grid place-items-center text-[10px] font-bold
                                  text-white shrink-0 ${avatarColor(barber.fullName)}`}
                    >
                      {initials(barber.fullName)}
                    </span>
                    <span className="text-sm font-medium">{barberName(barber)}</span>
                    {selected && <Check size={15} className="ms-auto shrink-0 text-gold-600" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ---- tick the services that were done ---- */}
          <div>
            <label className="label">{t('invoices.items')} *</label>
            <div className="grid sm:grid-cols-2 gap-2 max-h-[320px] overflow-y-auto p-1">
              {services.map((service) => {
                const qty = picked[service.id] ?? 0;
                const selected = qty > 0;
                return (
                  <div
                    key={service.id}
                    className={`rounded-lg border transition-colors ${
                      selected
                        ? 'border-gold-500 bg-gold-50 dark:bg-gold-500/10'
                        : 'border-ink-200 dark:border-ink-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleService(service.id)}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-start"
                    >
                      <span
                        className={`w-5 h-5 rounded border grid place-items-center shrink-0 transition-colors ${
                          selected
                            ? 'bg-gold-500 border-gold-500 text-ink-950'
                            : 'border-ink-300 dark:border-ink-600'
                        }`}
                      >
                        {selected && <Check size={13} strokeWidth={3} />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium truncate">{pick(service)}</span>
                      </span>
                      <span className="text-sm font-bold tabular-nums shrink-0">
                        {money(service.price)}
                      </span>
                    </button>

                    {/* Quantity only appears once the service is actually picked. */}
                    {selected && (
                      <div className="flex items-center justify-between gap-2 px-3 pb-2.5 -mt-1">
                        <span className="text-[11px] text-ink-500">{t('invoices.quantity')}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="w-7 h-7 rounded-lg bg-white dark:bg-ink-800 border border-ink-200
                                       dark:border-ink-700 grid place-items-center"
                            onClick={() => bumpQty(service.id, -1)}
                          >
                            <Minus size={13} />
                          </button>
                          <span className="w-6 text-center text-sm font-bold tabular-nums">{qty}</span>
                          <button
                            type="button"
                            className="w-7 h-7 rounded-lg bg-white dark:bg-ink-800 border border-ink-200
                                       dark:border-ink-700 grid place-items-center"
                            onClick={() => bumpQty(service.id, 1)}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ---- payment ---- */}
          <div>
            <label className="label">{t('invoices.paymentMethod')}</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {['CASH', 'CARD', 'TRANSFER', 'WALLET'].map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`px-3 py-2.5 rounded-lg border text-sm font-semibold transition-colors ${
                    paymentMethod === method
                      ? 'border-gold-500 bg-gold-50 dark:bg-gold-500/10 text-gold-700 dark:text-gold-400'
                      : 'border-ink-200 dark:border-ink-700 hover:border-ink-300'
                  }`}
                >
                  {t(`invoices.${method}`)}
                </button>
              ))}
            </div>
          </div>

          {/* The list price is what the services add up to; the cashier can
              charge less. The gap is shown as a discount so it is never a
              silent change. */}
          <div className="rounded-lg bg-ink-50 dark:bg-ink-800/50 p-3 space-y-2.5">
            <div className="flex justify-between items-center text-sm">
              <span className="text-ink-500">{t('invoices.listTotal')}</span>
              <span className="tabular-nums">{money(total)}</span>
            </div>

            <div className="flex justify-between items-center gap-3">
              <div className="min-w-0">
                <span className="font-bold block">{t('invoices.amountPaid')}</span>
                <span className="text-[11px] text-ink-500">{t('invoices.editTotalHint')}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {discount !== 0 && (
                  <button
                    type="button"
                    className="btn-ghost btn-sm !px-2"
                    title={t('invoices.resetTotal')}
                    onClick={() => setCharged(null)}
                  >
                    <RotateCcw size={14} />
                  </button>
                )}
                <input
                  type="number"
                  min={0}
                  max={total}
                  step="0.5"
                  className="input !w-32 text-lg font-extrabold tabular-nums
                             text-gold-600 dark:text-gold-400"
                  value={charged === null ? total : charged}
                  onChange={(e) => setCharged(e.target.value)}
                  onFocus={(e) => e.target.select()}
                />
              </div>
            </div>

            {discount > 0 && (
              <div className="flex justify-between items-center text-sm pt-2 border-t border-ink-200 dark:border-ink-700">
                <span className="text-ink-500">{t('invoices.discount')}</span>
                <span className="tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                  − {money(discount)}
                </span>
              </div>
            )}
            {payable > total && (
              <p className="text-xs text-red-600 dark:text-red-400 pt-1">
                {t('invoices.discountTooBig')}
              </p>
            )}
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
                <p className="text-xs text-ink-500 mt-1">
                  {t('invoices.paymentMethod')}: {t(`invoices.${detail.paymentMethod}`)}
                </p>
              </div>
              <Badge status={detail.status}>{t(`invoices.status${detail.status}`)}</Badge>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('services.title')}</th>
                    <th>{t('invoices.quantity')}</th>
                    <th>{t('invoices.total')}</th>
                    {canSeeCommission && <th>{t('invoices.commission')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {detail.items?.map((item) => (
                    <tr key={item.id}>
                      <td className="text-sm">
                        {lang === 'ar' ? item.nameAr || item.name : item.name}
                      </td>
                      <td className="tabular-nums">{item.quantity}</td>
                      <td className="tabular-nums">{money(item.lineTotal)}</td>
                      {canSeeCommission && (
                        <td className="tabular-nums text-gold-600 dark:text-gold-400">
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
              {detail.discount > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className="text-ink-500">{t('invoices.listTotal')}</span>
                    <span className="tabular-nums">{money(detail.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-500">{t('invoices.discount')}</span>
                    <span className="tabular-nums text-rose-600 dark:text-rose-400">
                      − {money(detail.discount)}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-bold text-base">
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
