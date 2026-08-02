import dayjs from 'dayjs';
import 'dayjs/locale/ar';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

export { dayjs };

export function formatMoney(value, lang = 'en', currency = 'EGP') {
  const n = Number(value ?? 0);
  const formatted = new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
  return `${formatted} ${lang === 'ar' ? 'ج.م' : currency}`;
}

export function formatNumber(value, lang = 'en') {
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US').format(Number(value ?? 0));
}

export function formatDate(value, lang = 'en', pattern = 'DD MMM YYYY') {
  if (!value) return '—';
  return dayjs(value).locale(lang === 'ar' ? 'ar' : 'en').format(pattern);
}

export function formatDateTime(value, lang = 'en') {
  return formatDate(value, lang, 'DD MMM YYYY · HH:mm');
}

export function formatTime(value) {
  if (!value) return '—';
  return dayjs(value).format('HH:mm');
}

export function fromNow(value, lang = 'en') {
  if (!value) return '—';
  return dayjs(value).locale(lang === 'ar' ? 'ar' : 'en').fromNow();
}

/** Deterministic avatar colour from a name — avoids storing an image. */
export function avatarColor(seed = '') {
  const palette = [
    'bg-amber-500', 'bg-emerald-500', 'bg-sky-500', 'bg-violet-500',
    'bg-rose-500', 'bg-teal-500', 'bg-indigo-500', 'bg-orange-500',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  return palette[Math.abs(hash) % palette.length];
}

export function initials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export const STATUS_STYLES = {
  ACTIVE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  PENDING: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  SUSPENDED: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400',
  ARCHIVED: 'bg-ink-200 text-ink-600 dark:bg-ink-700 dark:text-ink-300',
  CONFIRMED: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400',
  IN_PROGRESS: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-400',
  COMPLETED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  CANCELLED: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400',
  NO_SHOW: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400',
  PAID: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  REFUNDED: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400',
  APPROVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400',
  PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  ABSENT: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400',
  ON_LEAVE: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400',
};

export const CHART_COLORS = [
  '#C9A227', '#3B82F6', '#10B981', '#8B5CF6',
  '#F59E0B', '#EF4444', '#14B8A6', '#EC4899',
];
