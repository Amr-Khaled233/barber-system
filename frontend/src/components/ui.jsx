import { useEffect, useState } from 'react';
import { X, AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2 } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { STATUS_STYLES, avatarColor, initials } from '../utils/format.js';

// ------------------------------------------------------------------ Card
export function Card({ children, className = '', ...rest }) {
  return (
    <div className={`card p-4 sm:p-5 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function SectionHeader({ title, subtitle, action }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h2 className="text-lg font-bold text-ink-900 dark:text-ink-50 truncate">{title}</h2>
        {subtitle && <p className="text-sm text-ink-500 dark:text-ink-400 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

// ------------------------------------------------------------- PageHeader
export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink-900 dark:text-ink-50">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-ink-500 dark:text-ink-400 mt-1">{subtitle}</p>
        )}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

// ----------------------------------------------------------------- Badge
export function Badge({ status, children, className = '' }) {
  const style = STATUS_STYLES[status] ?? 'bg-ink-100 text-ink-700 dark:bg-ink-800 dark:text-ink-300';
  return <span className={`badge ${style} ${className}`}>{children ?? status}</span>;
}

// ---------------------------------------------------------------- Avatar
export function Avatar({ name = '', src, size = 'md' }) {
  const sizes = {
    xs: 'w-7 h-7 text-[10px]',
    sm: 'w-9 h-9 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-16 h-16 text-lg',
    xl: 'w-24 h-24 text-2xl',
  };
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${sizes[size]} rounded-full object-cover ring-2 ring-white dark:ring-ink-800`}
      />
    );
  }
  return (
    <div
      className={`${sizes[size]} ${avatarColor(name)} rounded-full grid place-items-center
                  font-bold text-white shrink-0 ring-2 ring-white dark:ring-ink-800`}
      title={name}
    >
      {initials(name) || '?'}
    </div>
  );
}

// ----------------------------------------------------------------- Modal
export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className="absolute inset-0 bg-ink-950/60 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative w-full ${widths[size]} bg-white dark:bg-ink-900
                    rounded-t-2xl sm:rounded-2xl shadow-lift border border-ink-200 dark:border-ink-800
                    max-h-[92vh] flex flex-col animate-slide-in`}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-ink-100 dark:border-ink-800">
          <h3 className="font-bold text-ink-900 dark:text-ink-50">{title}</h3>
          <button onClick={onClose} className="btn-ghost !p-2 rounded-lg" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div className="px-5 py-4 border-t border-ink-100 dark:border-ink-800 flex flex-wrap justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------------- ConfirmDialog
/**
 * Sensitive actions require an explicit confirmation, which the API also
 * enforces (it rejects unconfirmed requests with 428).
 */
export function ConfirmDialog({ open, onClose, onConfirm, title, message, danger, loading }) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title ?? t('confirm.title')}
      size="sm"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} disabled={loading}>
            {t('common.cancel')}
          </button>
          <button
            className={danger ? 'btn-danger' : 'btn-primary'}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            {t('common.confirm')}
          </button>
        </>
      }
    >
      <div className="flex gap-3">
        <div
          className={`shrink-0 w-10 h-10 rounded-full grid place-items-center ${
            danger ? 'bg-red-100 text-red-600 dark:bg-red-500/15' : 'bg-amber-100 text-amber-600 dark:bg-amber-500/15'
          }`}
        >
          <AlertTriangle size={20} />
        </div>
        <div>
          <p className="text-sm text-ink-700 dark:text-ink-200">{message}</p>
          <p className="text-xs text-ink-500 dark:text-ink-400 mt-2">{t('confirm.warning')}</p>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ EmptyState
export function EmptyState({ message, icon: Icon = Inbox, action }) {
  return (
    <div className="py-14 text-center">
      <div className="w-14 h-14 mx-auto rounded-full bg-ink-100 dark:bg-ink-800 grid place-items-center mb-3">
        <Icon size={24} className="text-ink-400" />
      </div>
      <p className="text-sm text-ink-500 dark:text-ink-400">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// --------------------------------------------------------------- Spinner
export function Spinner({ className = '' }) {
  return <Loader2 size={18} className={`animate-spin ${className}`} />;
}

export function LoadingBlock({ rows = 5 }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-12 w-full" />
      ))}
    </div>
  );
}

export function ErrorBlock({ message, onRetry }) {
  const { t } = useI18n();
  return (
    <div className="py-10 text-center">
      <AlertTriangle size={28} className="mx-auto text-red-500 mb-3" />
      <p className="text-sm text-ink-600 dark:text-ink-300">{message}</p>
      {onRetry && (
        <button className="btn-secondary btn-sm mt-4" onClick={onRetry}>
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Pagination
export function Pagination({ meta, onChange }) {
  const { t, isRtl } = useI18n();
  if (!meta || meta.totalPages <= 1) return null;

  const Prev = isRtl ? ChevronRight : ChevronLeft;
  const Next = isRtl ? ChevronLeft : ChevronRight;

  return (
    <div className="flex items-center justify-between gap-3 mt-4 flex-wrap">
      <p className="text-xs text-ink-500 dark:text-ink-400">
        {t('common.page')} {meta.page} {t('common.of')} {meta.totalPages} · {meta.total}{' '}
        {t('common.results')}
      </p>
      <div className="flex gap-2">
        <button
          className="btn-secondary btn-sm"
          disabled={meta.page <= 1}
          onClick={() => onChange(meta.page - 1)}
        >
          <Prev size={14} />
          {t('common.previous')}
        </button>
        <button
          className="btn-secondary btn-sm"
          disabled={meta.page >= meta.totalPages}
          onClick={() => onChange(meta.page + 1)}
        >
          {t('common.next')}
          <Next size={14} />
        </button>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- Toast
export function Toast({ message, type = 'success', onDismiss }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => onDismiss?.(), 4000);
    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  if (!message) return null;

  const styles = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-red-600 text-white',
    info: 'bg-ink-800 text-white',
  };

  return (
    <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-6 z-[60] animate-slide-in">
      <div className={`${styles[type]} rounded-xl px-4 py-3 shadow-lift text-sm font-medium flex items-center gap-3`}>
        <span className="flex-1">{message}</span>
        <button onClick={onDismiss} className="opacity-70 hover:opacity-100">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

/** Small hook so pages can fire toasts without prop drilling. */
export function useToast() {
  const [toast, setToast] = useState(null);
  return {
    toast,
    showToast: (message, type = 'success') => setToast({ message, type }),
    dismissToast: () => setToast(null),
  };
}

// ------------------------------------------------------------ DateRange
export function DateRangeFilter({ value, onChange }) {
  const { t } = useI18n();
  const presets = [
    { key: 'today', label: t('common.today') },
    { key: 'week', label: t('common.thisWeek') },
    { key: 'month', label: t('common.thisMonth') },
    { key: 'year', label: t('common.thisYear') },
  ];

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex rounded-lg overflow-hidden border border-ink-200 dark:border-ink-700">
        {presets.map((p) => (
          <button
            key={p.key}
            onClick={() => onChange({ preset: p.key, from: '', to: '' })}
            className={`px-3 py-2 text-xs font-semibold transition-colors ${
              value.preset === p.key
                ? 'bg-gold-500 text-ink-950'
                : 'bg-white text-ink-600 hover:bg-ink-100 dark:bg-ink-900 dark:text-ink-300 dark:hover:bg-ink-800'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="flex items-end gap-2">
        <div>
          <label className="label !mb-1">{t('common.from')}</label>
          <input
            type="date"
            className="input !py-2 text-xs"
            value={value.from ?? ''}
            onChange={(e) => onChange({ ...value, preset: '', from: e.target.value })}
          />
        </div>
        <div>
          <label className="label !mb-1">{t('common.to')}</label>
          <input
            type="date"
            className="input !py-2 text-xs"
            value={value.to ?? ''}
            onChange={(e) => onChange({ ...value, preset: '', to: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
}
