/**
 * Footer display modes: the homepage and the other pages each show the footer
 * open, half-open (compact strip) or closed (thin bar); small ones open on a click.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { DEFAULT_SITE_FOOTER, footerModeFor, isHomePath, withDefaults, type SiteFooterConfig } from '@/lib/site-footer'
import { SiteFooterView } from '@/components/layout/footer/SiteFooterView'

let pathname = '/'
let saved: Partial<SiteFooterConfig> | null = null
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/services/site-footer.service', () => ({
  useSiteFooter: () => ({ data: { footer: saved, stats: null } }),
}))

function wrap(ui: React.ReactNode, locale: 'en' | 'fa' | 'ar' = 'en') {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={{ en, fa, ar }[locale]} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

const mode = () => screen.getByTestId('site-footer').getAttribute('data-mode')

describe('footer display helpers', () => {
  it('knows the homepage', () => {
    expect(['/', '', '/?x=1', '//'].every(isHomePath)).toBe(true)
    expect(['/discover', '/reservation', '/cafe-aria'].some(isHomePath)).toBe(false)
  })

  it('defaults to open on the homepage and half-open elsewhere; older saves get the default', () => {
    expect(DEFAULT_SITE_FOOTER.display).toEqual({ home: 'open', otherPages: 'compact' })
    const old = withDefaults({ details: DEFAULT_SITE_FOOTER.details } as Partial<SiteFooterConfig>)
    expect(footerModeFor(old, '/')).toBe('open')
    expect(footerModeFor(old, '/discover')).toBe('compact')
    const custom = withDefaults({ display: { home: 'compact', otherPages: 'collapsed' } } as Partial<SiteFooterConfig>)
    expect(footerModeFor(custom, '/')).toBe('compact')
    expect(footerModeFor(custom, '/plan')).toBe('collapsed')
  })
})

describe('Footer by page', () => {
  beforeEach(() => {
    saved = null
  })

  async function renderFooter(path: string, locale: 'en' | 'fa' | 'ar' = 'en') {
    pathname = path
    const { Footer } = await import('@/components/layout/Footer')
    return wrap(<Footer />, locale)
  }

  it('homepage: the whole footer', async () => {
    await renderFooter('/')
    expect(mode()).toBe('open')
    expect(screen.getByTestId('footer-receipt')).toBeTruthy()
    expect(screen.queryByTestId('footer-expand')).toBeNull()
  })

  it('other pages: a strip of links that opens fully and closes again', async () => {
    await renderFooter('/discover')
    expect(mode()).toBe('compact')
    expect(screen.queryByTestId('footer-receipt')).toBeNull()
    expect(screen.getAllByRole('link').length).toBeGreaterThan(0)
    const more = screen.getByTestId('footer-expand')
    expect(more.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(more)
    expect(mode()).toBe('expanded')
    expect(screen.getByTestId('footer-receipt')).toBeTruthy()
    fireEvent.click(screen.getByTestId('footer-collapse'))
    expect(mode()).toBe('compact')
  })

  it('closed: one thin bar with no links until opened', async () => {
    saved = { display: { home: 'open', otherPages: 'collapsed' } } as Partial<SiteFooterConfig>
    await renderFooter('/reservation')
    expect(mode()).toBe('collapsed')
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: /Open footer/ }))
    expect(screen.getByTestId('footer-receipt')).toBeTruthy()
  })

  it.each(['fa', 'ar'] as const)('translated in %s', async (locale) => {
    await renderFooter('/discover', locale)
    expect(screen.getByTestId('footer-expand').textContent).not.toMatch(/showMore|siteFooter/)
  })
})

describe('editor preview', () => {
  it('follows the chosen mode', () => {
    wrap(<SiteFooterView config={{ ...DEFAULT_SITE_FOOTER, display: { home: 'open', otherPages: 'collapsed' } }} stats={null} preview mode="collapsed" />)
    expect(mode()).toBe('collapsed')
  })
})
