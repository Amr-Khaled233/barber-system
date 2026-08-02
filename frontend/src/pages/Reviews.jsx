import { useState } from 'react';
import { Star } from 'lucide-react';

import { useI18n } from '../i18n/index.jsx';
import { useFetch } from '../hooks/useApi.js';
import {
  Card, PageHeader, Avatar, EmptyState, LoadingBlock,
  ErrorBlock, Pagination,
} from '../components/ui.jsx';
import StatCard from '../components/StatCard.jsx';
import { formatDate, fromNow } from '../utils/format.js';

function Stars({ rating }) {
  return (
    <div className="flex gap-0.5" dir="ltr">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={14}
          className={n <= rating ? 'fill-gold-500 text-gold-500' : 'text-ink-300 dark:text-ink-700'}
        />
      ))}
    </div>
  );
}

export default function Reviews() {
  const { t, lang } = useI18n();
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useFetch('/system/reviews', { params: { page } });

  const reviews = data?.items ?? [];

  return (
    <>
      <PageHeader title={t('reviews.title')} subtitle={t('reviews.subtitle')} />

      {data?.averageRating !== undefined && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-4">
          <StatCard
            label={t('reviews.averageRating')}
            value={data.averageRating ? `${data.averageRating} ★` : '—'}
            icon={Star}
            accent="amber"
          />
          <StatCard label={t('common.results')} value={data.meta?.total ?? 0} accent="sky" />
        </div>
      )}

      {loading ? (
        <LoadingBlock rows={5} />
      ) : error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : reviews.length === 0 ? (
        <Card><EmptyState message={t('reviews.noReviews')} icon={Star} /></Card>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {reviews.map((review) => (
              <Card key={review.id}>
                <div className="flex items-start gap-3 mb-3">
                  <Avatar name={review.barber?.fullName} src={review.barber?.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm truncate">
                      {lang === 'ar'
                        ? review.barber?.fullNameAr || review.barber?.fullName
                        : review.barber?.fullName}
                    </p>
                    <p className="text-[11px] text-ink-500">
                      {review.customer?.fullName ?? '—'} · {fromNow(review.createdAt, lang)}
                    </p>
                  </div>
                  <Stars rating={review.rating} />
                </div>

                {review.comment && (
                  <p className="text-sm text-ink-600 dark:text-ink-300 leading-relaxed">
                    “{review.comment}”
                  </p>
                )}

                <p className="text-[11px] text-ink-400 mt-3">{formatDate(review.createdAt, lang)}</p>
              </Card>
            ))}
          </div>

          <Pagination meta={data?.meta} onChange={setPage} />
        </>
      )}
    </>
  );
}
