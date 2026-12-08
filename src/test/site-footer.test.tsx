/**
 * The receipt footer: time-of-day slots (also across midnight), occasions,
 * live numbers only above the minimum, and the superuser editor saving.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import fa from '@/i18n/locales/fa.json'
import en from '@/i18n/locales/en.json'
import {
  DEFAULT_SITE_FOOTER, activeOccasion, activeSlot, pickText, withDefaults, zonedClock, zonedMoment, type SiteFooterConfig,
} from '@/lib/site-footer'
import { SiteFooterView } from '@/components/layout/footer/SiteFooterView'

const { service } = vi.hoisted(() => ({
  service: { get: vi.fn(), save: vi.fn(), reset: vi.fn() },
}))
vi.mock('@/services/site-footer.service', async () => {
  const { useQuery } = await import('@tanstack/react-query')
  return {
    SITE_FOOTER_QUERY_KEY: ['site-footer'],
    siteFooterService: service,
    useSiteFooter: () => useQuery({ queryKey: ['site-footer'], queryFn: () => service.get() }),
  }
})
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('next/navigation', () => ({ usePathname: () => '/console/platform/footer', useRouter: () => ({ push: vi.fn() }) }))

const TZ = 'Asia/Tehran'
const at = (date: string, time: string) => zonedMoment(date, time, TZ)

function wrap(ui: React.ReactNode, locale: 'fa' | 'en' = 'en') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={locale === 'fa' ? fa : en} timeZone={TZ}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

describe('footer time helpers', () => {
  it('zonedMoment and zonedClock agree in Tehran time', () => {
    const z = zonedClock(at('2026-12-20', '23:30'), TZ)
    expect(z).toEqual({ date: '2026-12-20', minutes: 23 * 60 + 30 })
  })

  it('picks the slot for the hour, including the one that crosses midnight', () => {
    const slotAt = (time: string) => activeSlot(DEFAULT_SITE_FOOTER, at('2026-12-06', time))?.id
    expect(slotAt('08:00')).toBe(DEFAULT_SITE_FOOTER.timeOfDay.slots.find((s) => s.from === '05:00')?.id)
    expect(slotAt('23:30')).toBe(slotAt('02:00'))
    expect(slotAt('23:30')).toBe(DEFAULT_SITE_FOOTER.timeOfDay.slots.find((s) => s.from === '23:00')?.id)
    const off: SiteFooterConfig = { ...DEFAULT_SITE_FOOTER, timeOfDay: { ...DEFAULT_SITE_FOOTER.timeOfDay, enabled: false } }
    expect(activeSlot(off, at('2026-12-06', '08:00'))).toBeNull()
  })

  it('shows an occasion on its days only (both ends included), and not when switched off', () => {
    expect(activeOccasion(DEFAULT_SITE_FOOTER, at('2026-12-19', '00:10'))?.theme).toBe('yalda')
    expect(activeOccasion(DEFAULT_SITE_FOOTER, at('2026-12-22', '23:50'))?.theme).toBe('yalda')
    expect(activeOccasion(DEFAULT_SITE_FOOTER, at('2026-12-23', '00:10'))).toBeNull()
    const items = DEFAULT_SITE_FOOTER.occasions.items.map((o) => ({ ...o, enabled: o.theme !== 'yalda' }))
    expect(activeOccasion({ ...DEFAULT_SITE_FOOTER, occasions: { enabled: true, items } }, at('2026-12-20', '12:00'))).toBeNull()
  })

  it('pickText falls back to Persian, and withDefaults fills what an older save lacks', () => {
    expect(pickText({ fa: 'سلام', en: '', ar: '' }, 'en')).toBe('سلام')
    expect(pickText({ fa: 'سلام', en: 'Hi', ar: '' }, 'en-US')).toBe('Hi')
    const merged = withDefaults({ socials: [{ network: 'instagram', url: 'https://instagram.com/x' }] } as Partial<SiteFooterConfig>)
    expect(merged.receipt.sections.length).toBe(DEFAULT_SITE_FOOTER.receipt.sections.length)
    expect(merged.socials).toHaveLength(1)
  })
})

describe('SiteFooterView', () => {
  it('prints the links on the receipt and greets for the hour and occasion', () => {
    wrap(<SiteFooterView config={DEFAULT_SITE_FOOTER} stats={null} now={at('2026-12-20', '20:00')} />)
    const receipt = screen.getByTestId('footer-receipt')
    const first = DEFAULT_SITE_FOOTER.receipt.sections[0].lines[0]
    expect(within(receipt).getByRole('link', { name: new RegExp(first.label.en) })).toHaveAttribute('href', first.href)
    const live = screen.getByTestId('footer-live')
    expect(live.dataset.occasion).toBe(DEFAULT_SITE_FOOTER.occasions.items.find((o) => o.theme === 'yalda')?.id)
    expect(live.dataset.slot).toBe(DEFAULT_SITE_FOOTER.timeOfDay.slots.find((s) => s.from === '18:00')?.id)
  })

  it('hides switched-off lines', () => {
    const sections = DEFAULT_SITE_FOOTER.receipt.sections.map((s, i) =>
      i === 0 ? { ...s, lines: s.lines.map((l, k) => (k === 0 ? { ...l, enabled: false } : l)) } : s)
    const config = { ...DEFAULT_SITE_FOOTER, receipt: { ...DEFAULT_SITE_FOOTER.receipt, sections } }
    wrap(<SiteFooterView config={config} stats={null} now={at('2026-12-06', '12:00')} />)
    const off = DEFAULT_SITE_FOOTER.receipt.sections[0].lines[0]
    expect(screen.queryByRole('link', { name: new RegExp(off.label.en) })).not.toBeInTheDocument()
  })

  it('shows live numbers only when they reach the minimum', () => {
    const { unmount } = wrap(
      <SiteFooterView config={DEFAULT_SITE_FOOTER} stats={{ ordersToday: 3, activeBusinesses: 40 }} now={at('2026-12-06', '12:00')} />,
    )
    expect(screen.queryByText('3 orders today')).not.toBeInTheDocument()
    expect(screen.getByText('40 active businesses')).toBeInTheDocument()
    unmount()
    const off = { ...DEFAULT_SITE_FOOTER, details: { ...DEFAULT_SITE_FOOTER.details, liveStats: false } }
    wrap(<SiteFooterView config={off} stats={{ ordersToday: 300, activeBusinesses: 40 }} now={at('2026-12-06', '12:00')} />)
    expect(screen.queryByText('40 active businesses')).not.toBeInTheDocument()
  })

  it('stacks or splits on request, and renders in Persian', () => {
    wrap(<SiteFooterView config={DEFAULT_SITE_FOOTER} stats={null} now={at('2026-12-06', '12:00')} preview layout="stacked" />, 'fa')
    expect(document.querySelector('[data-layout="stacked"]')).toHaveClass('grid-cols-1')
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument()  // a preview is not the page footer
    expect(screen.getByTestId('footer-receipt')).toHaveTextContent(DEFAULT_SITE_FOOTER.receipt.sections[0].lines[0].label.fa)
  })
})

describe('footer editor', { timeout: 30_000 }, () => {
  beforeEach(() => {
    service.get.mockReset().mockResolvedValue({ footer: null, stats: null })
    service.save.mockReset().mockImplementation(async (footer: SiteFooterConfig) => ({ footer, stats: null }))
  })

  it('edits a receipt line in the chosen language and saves the whole footer', async () => {
    const { default: Page } = await import('@/app/console/platform/footer/page')
    wrap(<Page />)
    const save = await screen.findByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()
    expect(await screen.findByText(en.footerEditor.builtIn)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    const first = DEFAULT_SITE_FOOTER.receipt.sections[0].lines[0]
    const input = screen.getAllByRole('textbox', { name: `${en.footerEditor.receipt.lineLabel} (English)` })[0]
    expect(input).toHaveValue(first.label.en)
    fireEvent.change(input, { target: { value: 'Browse places' } })
    expect(screen.getByText(en.footerEditor.preview.unsaved)).toBeInTheDocument()

    fireEvent.click(save)
    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1))
    const sent = service.save.mock.calls[0][0] as SiteFooterConfig
    expect(sent.receipt.sections[0].lines[0].label).toEqual({ ...first.label, en: 'Browse places' })
    expect(sent.timeOfDay.slots).toHaveLength(DEFAULT_SITE_FOOTER.timeOfDay.slots.length)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled())
  })

  it('switches to the occasions tab and adds one', async () => {
    const { default: Page } = await import('@/app/console/platform/footer/page')
    wrap(<Page />)
    fireEvent.click(await screen.findByRole('tab', { name: en.footerEditor.tabs.occasions }))
    const before = screen.getAllByRole('button', { name: en.footerEditor.remove }).length
    fireEvent.click(screen.getByRole('button', { name: en.footerEditor.occasions.add }))
    expect(screen.getAllByRole('button', { name: en.footerEditor.remove })).toHaveLength(before + 1)
  })

  it('sets how much of the footer other pages show, previews and saves it', async () => {
    const { default: Page } = await import('@/app/console/platform/footer/page')
    wrap(<Page />)
    fireEvent.click(await screen.findByRole('tab', { name: en.footerEditor.tabs.details }))
    fireEvent.change(screen.getByTestId('footer-display-otherPages'), { target: { value: 'collapsed' } })
    fireEvent.change(screen.getByRole('combobox', { name: en.footerEditor.preview.page }), { target: { value: 'otherPages' } })
    expect(screen.getByTestId('site-footer').getAttribute('data-mode')).toBe('collapsed')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(service.save).toHaveBeenCalledTimes(1))
    expect((service.save.mock.calls[0][0] as SiteFooterConfig).display).toEqual({ home: 'open', otherPages: 'collapsed' })
  })
})
