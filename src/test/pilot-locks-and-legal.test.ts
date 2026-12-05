/**
 * Pilot readiness: features with no backend yet are parked (no menu entry, no
 * link, public pages not found, console pages show a notice), the discount box
 * is hidden, and /terms and /privacy have their texts in fa, en and ar.
 */
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { isFeatureLocked, isLockedRoute, lockedFeatureFor } from '@/config/locked-features'
import { buildBranchQuickActions } from '@/utils/branch-quick-actions'
import { middleware } from '@/middleware'

describe('parked features', () => {
  it('knows which routes are locked', () => {
    expect(lockedFeatureFor('/promotions')).toBe('promotions')
    expect(lockedFeatureFor('/console/promotions/abc')).toBe('promotions')
    expect(lockedFeatureFor('/console/bar/happy-hour')).toBe('promotions')
    expect(lockedFeatureFor('/loyalty?x=1')).toBe('loyalty')
    expect(lockedFeatureFor('/console/cafe/loyalty/')).toBe('loyalty')
    expect(lockedFeatureFor('/events')).toBe('events')
    expect(lockedFeatureFor('/console/food-court/vendors')).toBe('vendors')
    expect(lockedFeatureFor('/console/food-truck/stops')).toBe('verticalTools')
    // A business's branch site
    expect(lockedFeatureFor('/cafe-sara/main/promotions')).toBe('promotions')
    expect(lockedFeatureFor('/cafe-sara/main/loyalty')).toBe('loyalty')
    expect(lockedFeatureFor('/cafe-sara/main/events')).toBe('events')
    // Still open
    for (const path of ['/', '/menu', '/console/menu', '/console/orders/new', '/console/reviews', '/cafe-sara/main',
      '/cafe-sara/main/menu', '/cafe-sara/main/reservation', '/terms', '/privacy', '/promotionsx', null]) {
      expect(isLockedRoute(path)).toBe(false)
    }
    expect(isFeatureLocked('websiteBuilder')).toBe(true)
  })

  it('public pages answer not found and console pages show the notice', () => {
    const go = (path: string) => middleware(new NextRequest(`http://localhost:3000${path}`))
    expect(go('/promotions').headers.get('x-middleware-rewrite')).toContain('/_locked-feature')
    expect(go('/cafe-sara/main/loyalty').headers.get('x-middleware-rewrite')).toContain('/_locked-feature')
    const consolePage = go('/console/loyalty').headers.get('x-middleware-rewrite') ?? ''
    expect(consolePage).toContain('/console/locked?feature=loyalty')
    expect(go('/terms').headers.get('x-middleware-rewrite')).toBeNull()
    expect(go('/menu').headers.get('x-middleware-rewrite')).toBeNull()
  })

  it('branch quick actions drop the loyalty link', () => {
    const actions = buildBranchQuickActions({
      menu: { label: 'Menu', href: '/cafe-sara/main/menu' },
      reservation: null,
      loyalty: { label: 'Loyalty', href: '/cafe-sara/main/loyalty' },
      locations: null,
    } as Parameters<typeof buildBranchQuickActions>[0])
    expect(actions.map((a) => a.href)).toEqual(['/cafe-sara/main/menu'])
  })

  it('has notice texts for every locked feature in fa, en and ar', () => {
    for (const feature of ['promotions', 'loyalty', 'events', 'vendors', 'verticalTools']) {
      for (const messages of [en, fa, ar]) {
        const entry = (messages.lockedFeatures as Record<string, { title?: string; body?: string }>)[feature]
        expect(entry?.title && entry?.body).toBeTruthy()
      }
    }
  })
})

describe('legal pages', () => {
  const shape = (messages: typeof en) => {
    const legal = messages.legal as unknown as Record<string, Record<string, unknown>>
    return ['terms', 'privacy'].map((doc) => {
      const sections = legal[doc].sections as Record<string, { title: string; body: Record<string, string> }>
      return Object.entries(sections).map(([key, s]) => `${key}:${Object.keys(s.body).join(',')}`)
    })
  }

  it('terms and privacy have the same sections and paragraphs in fa, en and ar', () => {
    expect(shape(en)[0].length).toBeGreaterThanOrEqual(8)
    expect(shape(fa as typeof en)).toEqual(shape(en))
    expect(shape(ar as typeof en)).toEqual(shape(en))
    expect(Object.keys(fa.legal).sort()).toEqual(Object.keys(en.legal).sort())
    expect(Object.keys(ar.legal).sort()).toEqual(Object.keys(en.legal).sort())
  })

  it('has page titles for search engines', () => {
    for (const messages of [en, fa, ar]) {
      const seo = messages.seo as Record<string, { title: string; description: string }>
      expect(seo.terms.title && seo.privacy.description).toBeTruthy()
    }
  })
})
