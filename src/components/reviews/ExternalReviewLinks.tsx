'use client'

/**
 * "Our reviews on other sites" — links the business added (Google Maps,
 * TripAdvisor, Balad…). A rating shown here is the one the business copied
 * from that site, so it is labelled as such and never mixed into the rating
 * customers give on this site. Renders nothing when there are no links.
 */
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { ExternalLink, Star } from 'lucide-react'
import { businessReviewService } from '@/services/business-review.service'

export function ExternalReviewLinks({ tenantId, branchId }: { tenantId: string; branchId?: string }) {
  const t = useTranslations('externalReviews')
  const { data: links = [] } = useQuery({
    queryKey: ['external-review-links', tenantId, branchId ?? null],
    queryFn: () => businessReviewService.getExternalLinks(tenantId, branchId),
    enabled: Boolean(tenantId),
    staleTime: 5 * 60_000,
  })
  if (links.length === 0) return null

  return (
    <div className="mt-6 space-y-2" data-testid="external-review-links">
      <p className="text-sm font-medium text-[var(--fg)]">{t('title')}</p>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.id ?? link.url}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm text-[var(--fg)] hover:bg-[var(--card-hover)]"
            >
              <span className="font-medium">{link.platform === 'other' ? link.label : t(`platforms.${link.platform}`)}</span>
              {link.rating != null && (
                <span className="inline-flex items-center gap-0.5 text-[var(--fg-muted)]">
                  <Star className="h-3.5 w-3.5 fill-current text-[var(--rating,#f59e0b)]" aria-hidden="true" />
                  {link.rating.toFixed(1)}
                  {link.reviewCount != null && <span className="ms-0.5">({link.reviewCount.toLocaleString()})</span>}
                </span>
              )}
              <ExternalLink className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
              <span className="sr-only">{t('opensNewTab')}</span>
            </a>
          </li>
        ))}
      </ul>
      {links.some((l) => l.rating != null) && <p className="text-xs text-[var(--fg-muted)]">{t('reportedNote')}</p>}
    </div>
  )
}
