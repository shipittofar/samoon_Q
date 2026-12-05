/**
 * Review notifications on the frontend: the category is listed everywhere a
 * person filters or mutes notifications, and the live "reviews" topic makes
 * the console review page refetch.
 */
import { describe, it, expect, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { NOTIFICATION_CATEGORIES } from '@/services/notification-event-registry'
import { NOTIFICATION_CATEGORIES_WITH_LABELS } from '@/services/notification-preferences.service'
import { ALL_TOPICS, TOPIC_QUERY_KEYS, applyLiveChange } from '@/lib/live-updates'

describe('review notifications', () => {
  it('reviews can be filtered and muted like other categories', () => {
    expect(NOTIFICATION_CATEGORIES).toContain('review')
    expect(NOTIFICATION_CATEGORIES_WITH_LABELS.review).toBe('Reviews')
    for (const locale of [en, fa, ar]) {
      expect(locale.notifications.categories.reviews).toBeTruthy()
      expect(locale.console.breadcrumbs.reviews).toBeTruthy()
    }
  })

  it('a live "reviews" change refetches the console review page', () => {
    expect(ALL_TOPICS).toContain('reviews')
    expect(TOPIC_QUERY_KEYS.reviews).toEqual([['business-reviews']])
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    applyLiveChange(client, ['reviews'])
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['business-reviews'] }))
  })
})
