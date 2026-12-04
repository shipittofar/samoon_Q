/**
 * Ready-made settings: the picker fills the owner's form; a website design
 * changes only design choices, never texts or photos.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import type { HomepageLayout } from '@/types/website-builder'

const list = vi.fn()
vi.mock('@/services/presets.service', async (orig) => ({
  ...(await orig<typeof import('@/services/presets.service')>()),
  presetService: { list: (...a: unknown[]) => list(...a) },
}))
vi.mock('@/stores', () => ({
  useTenantStore: (pick: (s: unknown) => unknown) => pick({ tenant: { businessTypes: ['cafe'] } }),
  useAuthStore: (pick: (s: unknown) => unknown) => pick({ user: null }),
}))

import { PresetPicker } from '@/components/presets/PresetPicker'
import { applyDesign, designOf } from '@/components/presets/WebsiteDesignPresets'

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => ({
  day, open: '08:00', close: '22:00', isClosed: day === 'Friday',
}))

function renderPicker(onApply = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en}>
        <PresetPicker kind="working_hours" onApply={onApply} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  return onApply
}

describe('PresetPicker', () => {
  beforeEach(() => list.mockReset())

  it('asks for presets of the business type in the console language and fills the form', async () => {
    list.mockResolvedValue([{ id: 'p1', name: 'Cafe 8–22', description: 'Closed on Friday', data: { days: WEEK } }])
    const onApply = renderPicker()
    const select = await screen.findByLabelText('Use ready-made working hours')
    expect(list).toHaveBeenCalledWith('working_hours', { businessTypes: ['cafe'], language: 'en' })
    expect(screen.getByRole('button', { name: 'Fill in the form' })).toBeDisabled()
    await userEvent.selectOptions(select, 'p1')
    expect(screen.getByText('Closed on Friday')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fill in the form' }))
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', data: { days: WEEK } }))
    expect(screen.getByRole('status')).toHaveTextContent('"Cafe 8–22" is in the form; save to keep it.')
  })

  it('shows nothing when there are no presets', async () => {
    list.mockResolvedValue([])
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={en}>
          <PresetPicker kind="reservation_rules" onApply={vi.fn()} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(list).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})

describe('website designs', () => {
  const layout = {
    sections: [{ key: 'hero', enabled: true, order: 0 }],
    hero: { headline: 'My cafe' },
    about: { text: 'Our story' },
    contact: {},
    faq: [],
    theme: { borderRadius: 'sm', primaryColor: '#111111' },
    status: 'draft',
    brandTheme: 'classic',
    heroConfig: { layout: 'hero_a', backgroundType: 'image', backgroundImage: 'https://cdn/me.jpg', alignment: 'center' },
    image: 'https://cdn/logo.png',
  } as unknown as HomepageLayout

  it('a design only changes design choices; the hero photo and texts stay', () => {
    const patch = applyDesign(layout, {
      brandTheme: 'minimal',
      theme: { borderRadius: 'lg' },
      sections: [{ key: 'about', enabled: true, order: 0 }] as HomepageLayout['sections'],
      heroConfig: { layout: 'hero_b', alignment: 'left' },
    })
    expect(patch.brandTheme).toBe('minimal')
    expect(patch.theme).toEqual({ borderRadius: 'lg', primaryColor: '#111111' })
    expect(patch.heroConfig).toMatchObject({ layout: 'hero_b', backgroundImage: 'https://cdn/me.jpg' })
    expect(Object.keys(patch)).not.toEqual(expect.arrayContaining(['hero', 'about', 'image']))
  })

  it('saving a design takes only the design keys', () => {
    expect(Object.keys(designOf(layout)).sort()).toEqual(['brandTheme', 'heroConfig', 'sections', 'theme'])
  })

  it('has the same texts in every console language', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    const base = keys(en.presets).sort()
    expect(keys(fa.presets).sort()).toEqual(base)
    expect(keys(ar.presets).sort()).toEqual(base)
  })
})
