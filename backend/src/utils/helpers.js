import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import isoWeek from 'dayjs/plugin/isoWeek.js';

dayjs.extend(utc);
dayjs.extend(isoWeek);

export { dayjs };

/** Prisma Decimal -> plain number (safe for JSON + charts). */
export function num(value) {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  return Number(value.toString());
}

export function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Resolve a reporting window from query params.
 * Supports: preset ranges (today/week/month/year) or explicit from/to.
 */
export function resolveDateRange({ from, to, preset } = {}) {
  const now = dayjs();
  let start;
  let end;

  switch (preset) {
    case 'today':
      start = now.startOf('day');
      end = now.endOf('day');
      break;
    case 'yesterday':
      start = now.subtract(1, 'day').startOf('day');
      end = now.subtract(1, 'day').endOf('day');
      break;
    case 'week':
      start = now.startOf('isoWeek');
      end = now.endOf('isoWeek');
      break;
    case 'month':
      start = now.startOf('month');
      end = now.endOf('month');
      break;
    case 'year':
      start = now.startOf('year');
      end = now.endOf('year');
      break;
    default:
      start = from ? dayjs(from).startOf('day') : now.startOf('month');
      end = to ? dayjs(to).endOf('day') : now.endOf('day');
  }

  if (!start.isValid() || !end.isValid()) {
    throw Object.assign(new Error('Invalid date range'), { status: 400 });
  }

  return { start: start.toDate(), end: end.toDate() };
}

export function dateOnly(value = new Date()) {
  return dayjs(value).utc().startOf('day').toDate();
}

/** Group an array by a key selector into a Map. */
export function groupBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

export function parsePagination(query, defaultSize = 20) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(query.pageSize) || defaultSize));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function paginated(items, total, { page, pageSize }) {
  return {
    items,
    meta: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}
