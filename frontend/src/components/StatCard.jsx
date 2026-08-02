import { TrendingUp, TrendingDown } from 'lucide-react';

/**
 * KPI tile. Deliberately restrained: one number, one label, optional trend.
 * Colours are tuned so both themes keep the number as the loudest element.
 */
export default function StatCard({
  label,
  value,
  icon: Icon,
  trend,
  hint,
  accent = 'gold',
  loading,
}) {
  const accents = {
    gold: 'bg-gold-500/12 text-gold-600 dark:text-gold-400',
    emerald: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    sky: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
    violet: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
    rose: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
    amber: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
  };

  return (
    <div className="card p-4 sm:p-5 transition-shadow hover:shadow-lift">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500 dark:text-ink-400 truncate">
            {label}
          </p>

          {loading ? (
            <div className="skeleton h-8 w-24 mt-2" />
          ) : (
            <p className="mt-1.5 text-2xl sm:text-[28px] leading-tight font-extrabold text-ink-900 dark:text-ink-50 tabular-nums truncate">
              {value}
            </p>
          )}

          {(hint || trend !== undefined) && !loading && (
            <div className="mt-1.5 flex items-center gap-1.5 text-xs">
              {trend !== undefined && trend !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 font-semibold ${
                    trend >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {trend >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                  {Math.abs(trend)}%
                </span>
              )}
              {hint && <span className="text-ink-500 dark:text-ink-400 truncate">{hint}</span>}
            </div>
          )}
        </div>

        {Icon && (
          <div className={`shrink-0 w-10 h-10 rounded-xl grid place-items-center ${accents[accent]}`}>
            <Icon size={19} />
          </div>
        )}
      </div>
    </div>
  );
}
