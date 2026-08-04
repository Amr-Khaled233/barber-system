import { useState } from 'react';
import { Wallet, Plus, Trash2 } from 'lucide-react';

import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import {
  Card, PageHeader, Modal, ConfirmDialog, EmptyState, LoadingBlock,
  ErrorBlock, Pagination, DateRangeFilter, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { formatMoney, formatDate, dayjs } from '../utils/format.js';

const CATEGORIES = ['GENERAL', 'RENT', 'UTILITIES', 'SUPPLIES', 'SALARY', 'MAINTENANCE', 'MARKETING'];
const EMPTY = { title: '', titleAr: '', category: 'GENERAL', amount: '', note: '', spentAt: dayjs().format('YYYY-MM-DD') };

export default function Expenses() {
  const { t, lang } = useI18n();
  const { post, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ preset: 'month', from: '', to: '' });
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [confirm, setConfirm] = useState(null);

  const { data, loading, error, reload } = useFetch('/system/expenses', {
    params: { page, from: range.from || undefined, to: range.to || undefined },
  });

  const expenses = data?.items ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    try {
      await post('/system/expenses', {
        ...form,
        amount: Number(form.amount),
        spentAt: new Date(form.spentAt).toISOString(),
      });
      showToast(t('common.saved'));
      setModal(false);
      setForm(EMPTY);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doDelete = async () => {
    try {
      await del(`/system/expenses/${confirm.id}`);
      showToast(t('common.saved'));
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('expenses.title')} subtitle={t('expenses.subtitle')}>
        <button className="btn-primary" onClick={() => { setForm(EMPTY); setModal(true); }}>
          <Plus size={17} />
          {t('expenses.addExpense')}
        </button>
      </PageHeader>

      <Card className="mb-4 !p-3">
        <DateRangeFilter value={range} onChange={(next) => { setRange(next); setPage(1); }} />
      </Card>

      {data?.totalAmount !== undefined && (
        <div className="mb-4">
          <StatCard
            label={t('expenses.totalExpenses')}
            value={formatMoney(data.totalAmount, lang)}
            icon={Wallet}
            accent="rose"
          />
        </div>
      )}

      {loading ? (
        <LoadingBlock rows={5} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : expenses.length === 0 ? (
        <Card><EmptyState message={t('expenses.noExpenses')} icon={Wallet} /></Card>
      ) : (
        <Card className="!p-0 overflow-hidden">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('common.name')}</th>
                  <th className="hidden sm:table-cell">{t('expenses.category')}</th>
                  <th className="hidden md:table-cell">{t('expenses.spentAt')}</th>
                  <th>{t('expenses.amount')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((expense) => (
                  <tr key={expense.id}>
                    <td>
                      <p className="font-semibold text-sm">{lang === 'ar' ? expense.titleAr || expense.title : expense.title}</p>
                      {expense.note && <p className="text-[11px] text-ink-500 truncate">{expense.note}</p>}
                    </td>
                    <td className="hidden sm:table-cell">
                      <span className="badge bg-ink-100 dark:bg-ink-800 text-ink-600 dark:text-ink-300">
                        {t(`expenses.categories.${expense.category}`)}
                      </span>
                    </td>
                    <td className="hidden md:table-cell text-xs text-ink-500">
                      {formatDate(expense.spentAt, lang)}
                    </td>
                    <td className="font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatMoney(expense.amount, lang)}
                    </td>
                    <td>
                      <div className="flex justify-end">
                        <button
                          className="btn-ghost !p-2 rounded-lg text-red-500"
                          onClick={() => setConfirm(expense)}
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

          <div className="p-4">
            <Pagination meta={data?.meta} onChange={setPage} />
          </div>
        </Card>
      )}

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('expenses.addExpense')}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal(false)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={save} disabled={saving}>
              {saving && <Spinner />}
              {t('common.save')}
            </button>
          </>
        }
      >
        <form onSubmit={save} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('common.nameEn')} *</label>
              <input className="input" required minLength={2} value={form.title} onChange={update('title')} />
            </div>
            <div>
              <label className="label">{t('common.nameAr')}</label>
              <input className="input" dir="rtl" value={form.titleAr} onChange={update('titleAr')} />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">{t('expenses.amount')} *</label>
              <input className="input" type="number" min={0} step="0.5" required value={form.amount} onChange={update('amount')} />
            </div>
            <div>
              <label className="label">{t('expenses.category')}</label>
              <select className="input" value={form.category} onChange={update('category')}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{t(`expenses.categories.${c}`)}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label">{t('expenses.spentAt')}</label>
            <input className="input" type="date" value={form.spentAt} onChange={update('spentAt')} />
          </div>
          <div>
            <label className="label">{t('common.notes')}</label>
            <textarea className="input min-h-[70px]" maxLength={255} value={form.note} onChange={update('note')} />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={doDelete}
        message={`${t('common.delete')} — ${confirm?.title ?? ''}`}
        danger
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
