import { useState } from 'react';
import { ScrollText, Search, ChevronDown } from 'lucide-react';

import { useI18n } from '../i18n/index.jsx';
import { useFetch } from '../hooks/useApi.js';
import {
  Card, PageHeader, Avatar, EmptyState, LoadingBlock,
  ErrorBlock, Pagination,
} from '../components/ui.jsx';
import { formatDateTime, fromNow } from '../utils/format.js';

/** Colour-code the action family so the log scans quickly. */
function actionStyle(action = '') {
  if (action.includes('delete') || action.includes('reject') || action.includes('suspend')) {
    return 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400';
  }
  if (action.includes('create') || action.includes('approve')) {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400';
  }
  if (action.includes('update') || action.includes('commission')) {
    return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400';
  }
  return 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300';
}

export default function AuditLog() {
  const { t, lang, pick } = useI18n();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ action: '', entityType: '' });
  const [expanded, setExpanded] = useState(null);

  const { data, loading, error, reload } = useFetch('/system/audit', {
    params: {
      page,
      action: filters.action || undefined,
      entityType: filters.entityType || undefined,
    },
  });

  const entries = data?.items ?? [];

  return (
    <>
      <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle')} />

      <Card className="mb-4 !p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={16} className="absolute inset-y-0 my-auto start-3 text-ink-400" />
            <input
              className="input ps-9"
              placeholder={t('audit.action')}
              value={filters.action}
              onChange={(e) => {
                setFilters((f) => ({ ...f, action: e.target.value }));
                setPage(1);
              }}
            />
          </div>
          <select
            className="input !w-auto"
            value={filters.entityType}
            onChange={(e) => {
              setFilters((f) => ({ ...f, entityType: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">{t('common.all')}</option>
            {['User', 'Branch', 'CommissionRule', 'JoinRequest', 'Invoice', 'Appointment', 'Service', 'Report'].map(
              (entity) => <option key={entity} value={entity}>{entity}</option>,
            )}
          </select>
        </div>
      </Card>

      {loading ? (
        <LoadingBlock rows={8} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : entries.length === 0 ? (
        <Card><EmptyState message={t('audit.noEntries')} icon={ScrollText} /></Card>
      ) : (
        <>
          <div className="space-y-2">
            {entries.map((entry) => {
              const isOpen = expanded === entry.id;
              const hasPayload = entry.before || entry.after;

              return (
                <Card key={entry.id} className="!p-3.5">
                  <button
                    className="w-full flex items-start gap-3 text-start"
                    onClick={() => hasPayload && setExpanded(isOpen ? null : entry.id)}
                  >
                    <Avatar name={entry.actor?.fullName ?? entry.actorName ?? '?'} size="sm" />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`badge ${actionStyle(entry.action)}`}>{entry.action}</span>
                        <span className="text-xs text-ink-500">{entry.entityType}</span>
                        {entry.branch && (
                          <span className="badge bg-ink-100 dark:bg-ink-800 text-ink-500 text-[10px]">
                            {pick(entry.branch)}
                          </span>
                        )}
                      </div>

                      <p className="text-sm mt-1.5">
                        <span className="font-semibold">
                          {entry.actor
                            ? lang === 'ar'
                              ? entry.actor.fullNameAr || entry.actor.fullName
                              : entry.actor.fullName
                            : entry.actorName ?? '—'}
                        </span>
                        {entry.actor && (
                          <span className="text-ink-500"> · {t(`roles.${entry.actor.role}`)}</span>
                        )}
                      </p>

                      <p className="text-[11px] text-ink-400 mt-0.5">
                        {formatDateTime(entry.createdAt, lang)} · {fromNow(entry.createdAt, lang)}
                        {entry.ip && ` · ${entry.ip}`}
                      </p>
                    </div>

                    {hasPayload && (
                      <ChevronDown
                        size={16}
                        className={`shrink-0 text-ink-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    )}
                  </button>

                  {isOpen && hasPayload && (
                    <div className="grid sm:grid-cols-2 gap-3 mt-3 pt-3 border-t border-ink-100 dark:border-ink-800">
                      {entry.before && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-ink-500 mb-1">{t('audit.before')}</p>
                          <pre className="text-[11px] bg-ink-50 dark:bg-ink-800/60 rounded-lg p-2.5 overflow-x-auto" dir="ltr">
                            {JSON.stringify(entry.before, null, 2)}
                          </pre>
                        </div>
                      )}
                      {entry.after && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-ink-500 mb-1">{t('audit.after')}</p>
                          <pre className="text-[11px] bg-ink-50 dark:bg-ink-800/60 rounded-lg p-2.5 overflow-x-auto" dir="ltr">
                            {JSON.stringify(entry.after, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>

          <Pagination meta={data?.meta} onChange={setPage} />
        </>
      )}
    </>
  );
}
