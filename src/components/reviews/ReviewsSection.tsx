'use client'

import { ExternalReviewLinks } from './ExternalReviewLinks'
import { useState, useMemo } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Star, Filter, ChevronDown, PenLine, CheckCircle2 } from 'lucide-react'
import { cn } from '@/utils'
import { ReviewCard } from './ReviewCard'
import { RatingBreakdown } from './RatingBreakdown'
import { WriteReviewForm } from './WriteReviewForm'
import { useBusinessReviews, useMarkHelpful } from '@/hooks'
import { useAuthStore } from '@/stores'
import type { BusinessReviewFilters } from '@/types/business-review'
import { DEFAULT_REVIEW_FILTERS } from '@/types/business-review'

interface ReviewsSectionProps {
  tenantId: string
  tenantSlug: string
  branchId?: string
  initialRating?: number
  initialReviewCount?: number
}

const SORT_OPTIONS: BusinessReviewFilters['sort'][] = ['newest', 'highest', 'lowest', 'most_helpful']

const PAGE_SIZE = 6

export function ReviewsSection({
  tenantId,
  tenantSlug,
  branchId,
  initialRating,
  initialReviewCount,
}: ReviewsSectionProps) {
  const t = useTranslations('reviewsSection')
  const pathname = usePathname()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [writing, setWriting] = useState(false)
  const [posted, setPosted] = useState(false)
  const [filters, setFilters] = useState<Partial<BusinessReviewFilters>>({
    ...DEFAULT_REVIEW_FILTERS,
    branchId,
  })
  const [page, setPage] = useState(1)

  const { data, isLoading } = useBusinessReviews(tenantId, filters)
  const markHelpfulMutation = useMarkHelpful(tenantId)

  const reviews = data?.reviews ?? []
  const breakdown = data?.breakdown

  const displayedAvg = breakdown?.average ?? initialRating ?? 0
  const displayedCount = breakdown?.total ?? initialReviewCount ?? 0

  const visible = useMemo(() => reviews.slice(0, page * PAGE_SIZE), [reviews, page])
  const hasMore = visible.length < reviews.length

  function toggleFilter<K extends keyof BusinessReviewFilters>(key: K, value: BusinessReviewFilters[K]) {
    setFilters((prev) => ({ ...prev, [key]: prev[key] === value ? undefined : value }))
    setPage(1)
  }

  function setSort(sort: BusinessReviewFilters['sort']) {
    setFilters((prev) => ({ ...prev, sort }))
    setPage(1)
  }

  return (
    <section aria-labelledby="reviews-heading">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6 flex-wrap">
        <h2 id="reviews-heading"className="text-xl font-semibold text-[var(--fg)]">
          {t('heading')}
        </h2>
        {displayedCount > 0 && (
          <span className="flex items-center gap-1 text-sm text-[var(--fg-muted)]">
            <Star className="w-4 h-4 text-[var(--rating)] fill-[var(--rating)]"aria-hidden="true"/>
            <strong className="text-[var(--fg)]">{displayedAvg.toFixed(1)}</strong>
            <span>· {t('reviewsCount', { count: displayedCount })}</span>
          </span>
        )}
        {!writing && (
          isAuthenticated ? (
            <button
              type="button"
              onClick={() => { setWriting(true); setPosted(false) }}
              className="ms-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            >
              <PenLine className="w-4 h-4" aria-hidden="true" />
              {t('writeReview')}
            </button>
          ) : (
            <Link
              href={`/login?redirect=${encodeURIComponent(pathname ?? '/')}`}
              className="ms-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--border)] text-sm text-[var(--fg)] hover:bg-[var(--card-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            >
              <PenLine className="w-4 h-4" aria-hidden="true" />
              {t('signInToReview')}
            </Link>
          )
        )}
      </div>

      {writing && (
        <WriteReviewForm
          tenantId={tenantId}
          branchId={branchId}
          onCancel={() => setWriting(false)}
          onDone={() => { setWriting(false); setPosted(true) }}
        />
      )}
      {posted && (
        <p role="status" className="mb-6 flex items-center gap-2 text-sm text-[var(--success-text)]">
          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          {t('thanks')}
        </p>
      )}

      {/* Breakdown + filters row */}
      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-6 mb-8">
        {breakdown && <RatingBreakdown breakdown={breakdown} className="sm:w-56 shrink-0"/>}

        <div className="space-y-3">
          {/* Sort */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[var(--fg-muted)] uppercase tracking-widest">{t('sort')}</span>
            {SORT_OPTIONS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setSort(value)}
                aria-pressed={filters.sort === value}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]',
                  filters.sort === value
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                    : 'border-[var(--border)] text-[var(--fg-muted)] hover:bg-[var(--card-hover)]',
                )}
              >
                {t(`sortOptions.${value}`)}
              </button>
            ))}
          </div>

          {/* Quick filters */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[var(--fg-muted)] uppercase tracking-widest">
              <Filter className="w-3 h-3 inline me-1"aria-hidden="true"/>
              {t('filter')}
            </span>
            <button
              type="button"
              onClick={() => toggleFilter('verified', true)}
              aria-pressed={filters.verified === true}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]',
                filters.verified === true
                  ? 'bg-[var(--success)] text-[var(--success-fg)] border-[var(--success)]'
                  : 'border-[var(--border)] text-[var(--fg-muted)] hover:bg-[var(--card-hover)]',
              )}
            >
              {t('verifiedOnly')}
            </button>
            <button
              type="button"
              onClick={() => toggleFilter('withPhotos', true)}
              aria-pressed={filters.withPhotos === true}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]',
                filters.withPhotos === true
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--fg-muted)] hover:bg-[var(--card-hover)]',
              )}
            >
              {t('withPhotos')}
            </button>
            {[5, 4, 3].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => toggleFilter('rating', star as BusinessReviewFilters['rating'])}
                aria-pressed={filters.rating === star}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]',
                  filters.rating === star
                    ? 'bg-[var(--rating)] text-[var(--rating-fg)] border-[var(--rating)]'
                    : 'border-[var(--border)] text-[var(--fg-muted)] hover:bg-[var(--card-hover)]',
                )}
              >
                {star}★
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Review cards */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={i} className="h-48 rounded-2xl bg-[var(--card)] border border-[var(--border)] animate-pulse"aria-hidden="true"/>
          ))}
        </div>
      ) : visible.length > 0 ? (
        <>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            role="list"
            aria-label={t('listAria', { count: visible.length })}
          >
            {visible.map((review) => (
              <div key={review.id} role="listitem">
                <ReviewCard
                  review={review}
                  onMarkHelpful={(id) => markHelpfulMutation.mutate(id)}
                  className="h-full"
                />
              </div>
            ))}
          </div>

          {hasMore && (
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[var(--border)] text-sm text-[var(--fg-muted)] hover:bg-[var(--card-hover)] transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              >
                <ChevronDown className="w-4 h-4"aria-hidden="true"/>
                {t('showMore', { count: reviews.length - visible.length })}
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-[var(--fg-muted)] py-6 text-center">
          {displayedCount === 0 ? t('noReviews') : t('noMatch')}
        </p>
      )}
      <ExternalReviewLinks tenantId={tenantId} branchId={branchId} />
    </section>
  )
}
