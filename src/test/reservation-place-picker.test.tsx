/**
 * /reservation with no business chosen: the picker replaces the old dead end.
 * Search by name or "near me" (current location / saved address), only
 * branches that take reservations, each linking to its booking page.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import type { ReservationPlace } from '@/lib/reservations'

const places: ReservationPlace[] = [
  { tenantId: 't1', tenantSlug: 'cafe-aria', tenantName: 'Cafe Aria', branchId: 'a1', branchSlug: 'north', branchName: 'North', city: 'Tehran', point: { lat: 35.8, lng: 51.4 } },
  { tenantId: 't2', tenantSlug: 'salon-c', tenantName: 'Salon C', branchId: 'c1', branchSlug: 'one', branchName: 'One', city: 'Tehran', point: { lat: 35.7, lng: 51.4 } },
  { tenantId: 't2', tenantSlug: 'salon-c', tenantName: 'Salon C', branchId: 'c2', branchSlug: 'two', branchName: 'Two', city: 'Karaj', point: null },
]

const locateOnce = vi.fn()
const addressList = vi.fn()
let authenticated = false

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/reservation',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks', () => ({
  useReservationPlaces: () => ({ data: places, isPending: false, isError: false, refetch: vi.fn() }),
}))
vi.mock('@/hooks/location', () => ({ locateOnce: () => locateOnce() }))
vi.mock('@/services/address.service', () => ({ addressService: { list: () => addressList() } }))
vi.mock('@/stores', () => ({
  useAuthStore: (sel: (s: { isAuthenticated: boolean }) => unknown) => sel({ isAuthenticated: authenticated }),
}))

async function renderPicker(locale: 'en' | 'fa' | 'ar' = 'en') {
  const { ReservationPlacePicker } = await import('@/components/reservation/ReservationPlacePicker')
  const messages = { en, fa, ar }[locale]
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <ReservationPlacePicker />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

const hrefs = () => screen.queryAllByTestId('reservation-place').map((a) => a.getAttribute('href'))

describe('ReservationPlacePicker', () => {
  beforeEach(() => {
    locateOnce.mockReset()
    addressList.mockReset()
    authenticated = false
  })

  it('shows a search with every bookable branch, not a dead end', async () => {
    await renderPicker()
    expect(screen.queryByText('Choose a business first')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Where would you like to book?' })).toBeTruthy()
    expect(hrefs()).toEqual(['/cafe-aria/north/reservation', '/salon-c/one/reservation', '/salon-c/two/reservation'])
  })

  it('filters by name and city', async () => {
    const user = userEvent.setup()
    await renderPicker()
    await user.type(screen.getByLabelText('Search businesses that take reservations'), 'karaj')
    expect(hrefs()).toEqual(['/salon-c/two/reservation'])
    await user.clear(screen.getByLabelText('Search businesses that take reservations'))
    await user.type(screen.getByLabelText('Search businesses that take reservations'), 'nothing here')
    expect(screen.getByText(/Nothing matches/)).toBeTruthy()
  })

  it('near me: current location sorts nearest first with distances', async () => {
    const user = userEvent.setup()
    locateOnce.mockResolvedValue({ ok: true, fix: { point: { lat: 35.71, lng: 51.4 }, accuracyM: 20, timestamp: 1 } })
    await renderPicker()
    await user.click(screen.getByRole('tab', { name: /Near me/ }))
    expect(screen.getByText(/Use your location or pick a saved address/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Use my current location/ }))
    expect(await screen.findByText('Nearest to you first')).toBeTruthy()
    expect(hrefs()).toEqual(['/salon-c/one/reservation', '/cafe-aria/north/reservation'])
    const first = screen.getAllByTestId('reservation-place')[0]!
    expect(within(first).getByText(/km|m$/)).toBeTruthy()
  })

  it('near me: a denied location says so', async () => {
    const user = userEvent.setup()
    locateOnce.mockResolvedValue({ ok: false, reason: 'denied' })
    await renderPicker()
    await user.click(screen.getByRole('tab', { name: /Near me/ }))
    await user.click(screen.getByRole('button', { name: /Use my current location/ }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Location access is blocked/)
  })

  it('near me: a saved address is a starting point when signed in', async () => {
    const user = userEvent.setup()
    authenticated = true
    addressList.mockResolvedValue({
      results: [
        { id: 'h', custom_label: 'Home', formatted_address: 'x', street: 's', city: 'Karaj', latitude: '35.81', longitude: '51.4', is_default: true },
        { id: 'n', custom_label: 'No pin', formatted_address: 'y', street: 's', city: 'c', latitude: null, longitude: null, is_default: false },
      ],
    })
    await renderPicker()
    await user.click(screen.getByRole('tab', { name: /Near me/ }))
    await user.click(await screen.findByRole('button', { name: 'Home' }))
    expect(screen.queryByRole('button', { name: 'No pin' })).toBeNull()
    expect(screen.getByText('Nearest to “Home” first')).toBeTruthy()
    expect(hrefs()).toEqual(['/cafe-aria/north/reservation', '/salon-c/one/reservation'])
  })

  it.each(['fa', 'ar'] as const)('renders in %s', async (locale) => {
    await renderPicker(locale)
    expect(screen.getByRole('heading').textContent).not.toBe('reservation.pickerTitle')
    expect(screen.getAllByRole('tab')).toHaveLength(2)
  })
})
