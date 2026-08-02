import { useState } from 'react';
import { Scissors, Plus, Pencil, Trash2, Clock } from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { useFetch, useMutation } from '../hooks/useApi.js';
import { P } from '../constants/permissions.js';
import {
  Card, PageHeader, Badge, Modal, ConfirmDialog, EmptyState,
  LoadingBlock, ErrorBlock, Toast, useToast, Spinner,
} from '../components/ui.jsx';
import { formatMoney } from '../utils/format.js';

const EMPTY = { name: '', nameAr: '', price: 100, durationMin: 30, categoryId: '', color: '#C9A227', description: '' };

export default function Services() {
  const { can, activeBranchId, branches } = useAuth();
  const { t, pick } = useI18n();
  const { post, patch, del, loading: saving } = useMutation();
  const { toast, showToast, dismissToast } = useToast();

  const { data, loading, error, reload } = useFetch('/services', {
    params: { includeInactive: 'true' },
  });
  const { data: categoryData, reload: reloadCategories } = useFetch('/services/categories');

  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [confirm, setConfirm] = useState(null);
  const [categoryModal, setCategoryModal] = useState(false);
  const [categoryForm, setCategoryForm] = useState({ name: '', nameAr: '' });

  const services = data?.services ?? [];
  const categories = categoryData?.categories ?? [];
  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  // Group by category so the menu reads like an actual price list.
  const grouped = categories
    .map((category) => ({
      category,
      items: services.filter((s) => s.categoryId === category.id),
    }))
    .concat([{ category: null, items: services.filter((s) => !s.categoryId) }])
    .filter((group) => group.items.length > 0);

  const save = async (e) => {
    e.preventDefault();
    const payload = {
      ...form,
      price: Number(form.price),
      durationMin: Number(form.durationMin),
      categoryId: form.categoryId || null,
      branchId: activeBranchId !== 'all' ? activeBranchId : branches[0]?.id,
    };
    try {
      if (modal.mode === 'create') await post('/services', payload);
      else await patch(`/services/${modal.service.id}`, payload);
      showToast(t('common.saved'));
      setModal(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const saveCategory = async (e) => {
    e.preventDefault();
    try {
      await post('/services/categories', categoryForm);
      showToast(t('common.saved'));
      setCategoryModal(false);
      setCategoryForm({ name: '', nameAr: '' });
      reloadCategories();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  const doDelete = async () => {
    try {
      const result = await del(`/services/${confirm.id}`, { headers: { 'X-Confirm-Action': 'true' } });
      showToast(result.message ?? t('common.saved'), result.archived ? 'info' : 'success');
      setConfirm(null);
      reload();
    } catch (err) {
      showToast(err.friendlyMessage ?? t('common.error'), 'error');
    }
  };

  return (
    <>
      <PageHeader title={t('services.title')} subtitle={t('services.subtitle')}>
        {can(P.SERVICE_MANAGE) && (
          <>
            <button className="btn-secondary" onClick={() => setCategoryModal(true)}>
              <Plus size={17} />
              {t('services.addCategory')}
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                setForm(EMPTY);
                setModal({ mode: 'create' });
              }}
            >
              <Plus size={17} />
              {t('services.addService')}
            </button>
          </>
        )}
      </PageHeader>

      {loading ? (
        <LoadingBlock rows={5} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : services.length === 0 ? (
        <Card><EmptyState message={t('services.noServices')} icon={Scissors} /></Card>
      ) : (
        <div className="space-y-5">
          {grouped.map((group, index) => (
            <div key={group.category?.id ?? `uncat-${index}`}>
              <h3 className="text-sm font-bold uppercase tracking-wide text-ink-500 mb-2.5 px-1">
                {group.category ? pick(group.category) : t('common.all')}
              </h3>

              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {group.items.map((service) => (
                  <Card key={service.id} className={`!p-4 ${!service.isActive ? 'opacity-60' : ''}`}>
                    <div className="flex items-start gap-3">
                      <span
                        className="w-1.5 h-full min-h-[46px] rounded-full shrink-0"
                        style={{ background: service.color ?? '#C9A227' }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold truncate">{pick(service)}</h4>
                          {!service.isActive && (
                            <Badge status="ARCHIVED">{t('services.inactive')}</Badge>
                          )}
                        </div>

                        <div className="flex items-center gap-3 mt-1.5">
                          <span className="text-lg font-extrabold text-gold-600 dark:text-gold-400 tabular-nums">
                            {formatMoney(service.price)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs text-ink-500">
                            <Clock size={12} />
                            {service.durationMin} {t('appointments.minutes')}
                          </span>
                        </div>

                        {service.description && (
                          <p className="text-xs text-ink-500 mt-1.5 line-clamp-2">{service.description}</p>
                        )}
                      </div>

                      {can(P.SERVICE_MANAGE) && (
                        <div className="flex flex-col gap-0.5 shrink-0">
                          <button
                            className="btn-ghost !p-1.5 rounded-lg"
                            onClick={() => {
                              setForm({
                                name: service.name, nameAr: service.nameAr,
                                price: service.price, durationMin: service.durationMin,
                                categoryId: service.categoryId ?? '', color: service.color ?? '#C9A227',
                                description: service.description ?? '',
                              });
                              setModal({ mode: 'edit', service });
                            }}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            className="btn-ghost !p-1.5 rounded-lg text-red-500"
                            onClick={() => setConfirm(service)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ---------- service form ---------- */}
      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? t('services.addService') : t('services.editService')}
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
        <form onSubmit={save} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">{t('common.name')} (EN) *</label>
            <input className="input" required dir="ltr" value={form.name} onChange={update('name')} />
          </div>
          <div>
            <label className="label">{t('common.nameAr')} *</label>
            <input className="input" required dir="rtl" value={form.nameAr} onChange={update('nameAr')} />
          </div>
          <div>
            <label className="label">{t('services.price')} *</label>
            <input className="input" type="number" min={0} step="0.5" required value={form.price} onChange={update('price')} />
          </div>
          <div>
            <label className="label">{t('services.duration')} *</label>
            <input className="input" type="number" min={5} max={600} step={5} required value={form.durationMin} onChange={update('durationMin')} />
          </div>
          <div>
            <label className="label">{t('services.category')}</label>
            <select className="input" value={form.categoryId} onChange={update('categoryId')}>
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{pick(c)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">{t('services.color')}</label>
            <input className="input !p-1 h-[42px]" type="color" value={form.color} onChange={update('color')} />
          </div>
          <div className="sm:col-span-2">
            <label className="label">{t('common.details')}</label>
            <textarea className="input min-h-[70px]" maxLength={500} value={form.description} onChange={update('description')} />
          </div>
        </form>
      </Modal>

      {/* ---------- category form ---------- */}
      <Modal
        open={categoryModal}
        onClose={() => setCategoryModal(false)}
        title={t('services.addCategory')}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setCategoryModal(false)}>{t('common.cancel')}</button>
            <button className="btn-primary" onClick={saveCategory} disabled={saving}>
              {saving && <Spinner />}
              {t('common.create')}
            </button>
          </>
        }
      >
        <form onSubmit={saveCategory} className="space-y-4">
          <div>
            <label className="label">{t('common.name')} (EN) *</label>
            <input
              className="input"
              required
              dir="ltr"
              value={categoryForm.name}
              onChange={(e) => setCategoryForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">{t('common.nameAr')} *</label>
            <input
              className="input"
              required
              dir="rtl"
              value={categoryForm.nameAr}
              onChange={(e) => setCategoryForm((f) => ({ ...f, nameAr: e.target.value }))}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={doDelete}
        message={t('services.confirmDelete')}
        danger
        loading={saving}
      />

      <Toast {...toast} onDismiss={dismissToast} />
    </>
  );
}
