/**
 * The website builder is parked (src/config/locked-features.ts): no menu
 * entry, no settings module, no design presets, and its page shows a notice.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { isFeatureLocked, isLockedConfigModule, isLockedRoute } from '@/config/locked-features'
import { getAdminNavForBusinessTypes } from '@/modules/registry'
import { platformConfigurationRegistry } from '@/config'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/console/website',
  useSearchParams: () => new URLSearchParams(),
}))

describe('website builder is locked and hidden', () => {
  it('is locked, with its routes and settings module', () => {
    expect(isFeatureLocked('websiteBuilder')).toBe(true)
    expect(isLockedRoute('/console/website')).toBe(true)
    expect(isLockedRoute('/console/website/?tab=hero')).toBe(true)
    expect(isLockedRoute('/console/websites')).toBe(false)
    expect(isLockedRoute('/console/menu')).toBe(false)
    expect(isLockedConfigModule('website_builder')).toBe(true)
    expect(isLockedConfigModule('authentication')).toBe(false)
    // Still registered (so it can come back), just not shown.
    expect(platformConfigurationRegistry.getModule('website_builder')).toBeTruthy()
  })

  it('the builder is still in the module registry but every menu filter drops it', () => {
    const nav = getAdminNavForBusinessTypes(['restaurant'])
    expect(nav.some((i) => i.href === '/console/website')).toBe(true)
    expect(nav.filter((i) => !isLockedRoute(i.href)).some((i) => i.href === '/console/website')).toBe(false)
  })

  it('its page shows the notice instead of the builder', async () => {
    const { default: WebsiteBuilderPage } = await import('@/app/console/website/page')
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <WebsiteBuilderPage />
      </NextIntlClientProvider>,
    )
    expect(screen.getByTestId('locked-feature')).toHaveAttribute('data-feature', 'websiteBuilder')
    expect(screen.getByRole('heading', { name: 'Website builder is coming' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the console' })).toHaveAttribute('href', '/console')
  })

  it('has the notice texts in every console language', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    const base = keys(en.lockedFeatures).sort()
    expect(keys(fa.lockedFeatures).sort()).toEqual(base)
    expect(keys(ar.lockedFeatures).sort()).toEqual(base)
  })
})
