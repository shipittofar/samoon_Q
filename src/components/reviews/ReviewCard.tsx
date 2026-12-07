'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Star, ThumbsUp, ChevronDown, ChevronUp, BadgeCheck, MessageSquare, Camera, Eye, EyeOff, X, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/utils'
import type { BusinessReview, ReviewPhoto } from '@/types/business-review'

interface ReviewCardProps {
  review: BusinessReview
  onMarkHelpful?: (id: string) => void
  onReply?: (id: string) => void
  showModActions?: boolean
  /** Console: hide or show one photo (shows hidden photos dimmed, with a toggle). */
  onTogglePhotoHidden?: (photoId: string, hidden: boolean) => void
  className?: string
}

function StarRow({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'xs' }) {
  const t = useTranslations('reviewCard')
  const cls = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'
  return (
    <div className="flex gap-0.5"aria-label={t('starsOutOf5', { rating })} role="img">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          className={cn(cls, i < rating ? 'text-[var(--rating)] fill-[var(--rating)]' : 'text-[var(--fg-subtle)] fill-[var(--border-strong)]')}
          aria-hidden="true"
        />
      ))}
    </div>
  )
}

function Avatar({ name, avatar }: { name: string; avatar?: string }) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  if (avatar) {
    return (
      <img
        src={avatar}
        alt={name}
        className="w-9 h-9 rounded-full object-cover shrink-0"
      />
    )
  }
  return (
    <div
      className="w-9 h-9 rounded-full bg-[var(--accent)] flex items-center justify-center text-[var(--accent-fg)] text-sm font-bold shrink-0"
      aria-hidden="true"
    >
      {initials}
    </div>
  )
}

/** The review's photos: its photo list when the API gives one, otherwise the plain URLs. */
function photosOf(review: BusinessReview, includeHidden: boolean): ReviewPhoto[] {
  if (review.photos) return review.photos.filter((p) => includeHidden || !p.hidden)
  return (review.images ?? []).map((url) => ({ id: url, url, hidden: false }))
}

function PhotoViewer({ photos, start, onClose }: { photos: ReviewPhoto[]; start: number; onClose: () => void }) {
  const t = useTranslations('reviewCard')
  const [index, setIndex] = useState(start)
  const step = useCallback((d: number) => setIndex((i) => (i + d + photos.length) % photos.length), [photos.length])
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      // Arrows follow the on-screen buttons: "next" sits at the end side,
      // which is the left in RTL (fa/ar).
      const rtl = document.documentElement.dir === 'rtl'
      if (e.key === 'ArrowRight') step(rtl ? -1 : 1)
      if (e.key === 'ArrowLeft') step(rtl ? 1 : -1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, step])
  const photo = photos[index]
  if (!photo) return null
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('photoOf', { index: index + 1, total: photos.length })}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <img
        src={photo.url}
        alt={t('reviewPhotoAlt', { index: index + 1 })}
        className="max-h-[85vh] max-w-full rounded-xl object-contain"
        onClick={(e) => e.stopPropagation()}
      />
      <button
        type="button"
        autoFocus
        onClick={onClose}
        aria-label={t('closePhoto')}
        className="absolute top-4 end-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white"
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </button>
      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); step(-1) }}
            aria-label={t('prevPhoto')}
            className="absolute start-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white"
          >
            <ChevronLeft className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); step(1) }}
            aria-label={t('nextPhoto')}
            className="absolute end-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white"
          >
            <ChevronRight className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
          </button>
          <span className="absolute bottom-4 inset-x-0 text-center text-sm text-white/80">
            {t('photoOf', { index: index + 1, total: photos.length })}
          </span>
        </>
      )}
    </div>
  )
}

const VISIT_TYPE_KEYS: Record<NonNullable<BusinessReview['visitType']>, string> = {
  dine_in: 'dineIn',
  takeaway: 'takeaway',
  delivery: 'delivery',
}

export function ReviewCard({ review, onMarkHelpful, onReply, showModActions = false, onTogglePhotoHidden, className }: ReviewCardProps) {
  const t = useTranslations('reviewCard')
  const [expanded, setExpanded] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  const photos = photosOf(review, Boolean(onTogglePhotoHidden))
  const viewable = photos.filter((p) => !p.hidden)
  const TRUNCATE_AT = 220
  const shouldTruncate = review.comment.length > TRUNCATE_AT

  const visibleComment = shouldTruncate && !expanded
    ? `${review.comment.slice(0, TRUNCATE_AT)}…`
    : review.comment

  const dateStr = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(
    new Date(review.created_at),
  )

  return (
    <article
      className={cn(
        'p-4 bg-[var(--card)] rounded-2xl border border-[var(--border)] shadow-[var(--shadow-soft)] flex flex-col gap-3',
        review.pinned && 'border-[var(--accent)]/40',
        className,
      )}
      aria-label={t('reviewByNameStars', { name: review.customerName, rating: review.rating })}
    >
      {/* Header */}
      <div className="flex items-start gap-3">
        <Avatar name={review.customerName} avatar={review.avatar} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-semibold text-[var(--fg)]">{review.customerName}</span>
            {review.verifiedVisit && (
              <span
                className="inline-flex items-center gap-0.5 text-xs text-[var(--success-text)] font-medium"
                title={t('verifiedVisit')}
              >
                <BadgeCheck className="w-3.5 h-3.5"aria-hidden="true"/>
                {t('verified')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <StarRow rating={review.rating} />
            <span className="text-xs text-[var(--fg-muted)]">{dateStr}</span>
            {review.visitType && (
              <span className="text-xs text-[var(--fg-muted)]">· {t(`visitTypes.${VISIT_TYPE_KEYS[review.visitType]}`)}</span>
            )}
          </div>
        </div>
      </div>

      {/* Title */}
      {review.title && (
        <p className="text-sm font-semibold text-[var(--fg)]">{review.title}</p>
      )}

      {/* Comment */}
      <div>
        <p className="text-sm text-[var(--fg-muted)] leading-relaxed">{visibleComment}</p>
        {shouldTruncate && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="mt-1 inline-flex items-center gap-0.5 text-xs text-[var(--accent)] hover:underline"
            aria-expanded={expanded}
          >
            {expanded ? (
              <><ChevronUp className="w-3 h-3"aria-hidden="true"/>{t('showLess')}</>
            ) : (
              <><ChevronDown className="w-3 h-3"aria-hidden="true"/>{t('readMore')}</>
            )}
          </button>
        )}
      </div>

      {/* Photo thumbnails */}
      {photos.length > 0 && (
        <div className="flex gap-2 flex-wrap"role="list"aria-label={t('reviewPhotosAria')}>
          {photos.map((photo, i) => (
            <div key={photo.id} role="listitem" className="relative">
              <button
                type="button"
                onClick={() => !photo.hidden && setViewing(viewable.indexOf(photo))}
                disabled={photo.hidden}
                aria-label={t('openPhotoAria', { index: i + 1 })}
                className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent)] disabled:cursor-default"
              >
                <img
                  src={photo.thumbnailUrl || photo.url}
                  alt={t('reviewPhotoAlt', { index: i + 1 })}
                  loading="lazy"
                  className={cn('w-16 h-16 rounded-xl object-cover border border-[var(--border)]', photo.hidden && 'opacity-40 grayscale')}
                />
              </button>
              {photo.hidden && (
                <span className="absolute top-1 start-1 px-1.5 rounded bg-black/70 text-[10px] text-white">{t('photoHidden')}</span>
              )}
              {onTogglePhotoHidden && (
                <button
                  type="button"
                  onClick={() => onTogglePhotoHidden(photo.id, !photo.hidden)}
                  aria-label={photo.hidden ? t('showPhoto') : t('hidePhoto')}
                  title={photo.hidden ? t('showPhoto') : t('hidePhoto')}
                  className="absolute -bottom-2 -end-2 w-6 h-6 rounded-full bg-[var(--card)] border border-[var(--border)] text-[var(--fg-muted)] flex items-center justify-center hover:text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  {photo.hidden ? <Eye className="w-3.5 h-3.5" aria-hidden="true" /> : <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {viewing !== null && viewable.length > 0 && (
        <PhotoViewer photos={viewable} start={viewing} onClose={() => setViewing(null)} />
      )}

      {/* Owner reply */}
      {review.ownerReply && (
        <div className="bg-[var(--bg-secondary)] rounded-xl p-3 border-s-2 border-[var(--accent)]">
          <div className="flex items-center gap-1.5 mb-1">
            <MessageSquare className="w-3.5 h-3.5 text-[var(--accent)]"aria-hidden="true"/>
            <span className="text-xs font-semibold text-[var(--fg)]">{review.ownerReply.authorName}</span>
            <span className="text-xs text-[var(--fg-muted)]">·</span>
            <span className="text-xs text-[var(--fg-muted)]">
              {new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' }).format(
                new Date(review.ownerReply.created_at),
              )}
            </span>
          </div>
          <p className="text-sm text-[var(--fg-muted)] leading-relaxed">{review.ownerReply.text}</p>
        </div>
      )}

      {/* Footer actions */}
      <div className="flex items-center gap-3 pt-1 border-t border-[var(--border)]">
        {onMarkHelpful && (
          <button
            type="button"
            onClick={() => onMarkHelpful(review.id)}
            className="inline-flex items-center gap-1 text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent)] rounded"
            aria-label={t('markHelpfulAria', { count: review.helpfulCount })}
          >
            <ThumbsUp className="w-3.5 h-3.5"aria-hidden="true"/>
            <span>{t('helpfulCount', { count: review.helpfulCount })}</span>
          </button>
        )}

        {!onMarkHelpful && review.helpfulCount > 0 && (
          <span className="inline-flex items-center gap-1 text-xs text-[var(--fg-muted)]">
            <ThumbsUp className="w-3.5 h-3.5"aria-hidden="true"/>
            {t('helpfulSuffix', { count: review.helpfulCount })}
          </span>
        )}

        {viewable.length > 0 && !onMarkHelpful && (
          <span className="inline-flex items-center gap-1 text-xs text-[var(--fg-muted)]">
            <Camera className="w-3.5 h-3.5"aria-hidden="true"/>
            {t('photosCount', { count: viewable.length })}
          </span>
        )}

        {onReply && !review.ownerReply && (
          <button
            type="button"
            onClick={() => onReply(review.id)}
            className="ms-auto inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline focus:outline-none focus:ring-2 focus:ring-[var(--accent)] rounded"
          >
            <MessageSquare className="w-3.5 h-3.5"aria-hidden="true"/>
            {t('reply')}
          </button>
        )}
      </div>
    </article>
  )
}
