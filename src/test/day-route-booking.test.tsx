/**
 * Day route, screens 4–5: reserve a table and order a pickup ready on arrival
 * from a stop, without leaving the route.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import { localDay, readyAtFor, slotForArrival } from '@/lib/planner/stop-booking'
import { useDayPlanStore } from '@/stores/day-plan-store'
import type { SheetStop } from '@/components/plan/ReserveSheet'

const HOME = { lat: 35.7, lng: 51.4 }

const h = vi.hoisted(() => ({
  auth: { isAuthenticated: true, user: { first_name: 'Sara', last_name: 'K', phone_number: '09120000000' } as Record<string, string> | null },
  slots: ['12:00', '13:00', '13:30', '19:00'] as string[],
  reserve: vi.fn(),
  order: vi.fn(),
  checkout: {
    orderingEnabled: true,
    orderTypes: { pickup: true, delivery: false, dineIn: true, default: 'pickup' },
    payments: { cash: true, wallet: true, card: true, online: false, cashOnDelivery: false, default: 'cash' },
  } as Record<string, unknown>,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/plan',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/stores', () => ({
  useAuthStore: (sel?: (s: typeof h.auth) => unknown) => (sel ? sel(h.auth) : h.auth),
}))
vi.mock('@/hooks/use-money', () => ({ useMoney: () => ({ formatIn: (n: number, c?: string) => `${n} ${c}` }) }))
vi.mock('@/hooks', () => ({
  useDiscover: () => ({
    data: [
      {
        tenant: { id: 'aria', slug: 'aria', name: 'Cafe Aria', businessTypes: ['cafe'], settings: { featureFlags: { 'menu.enabled': true, 'ordering.enabled': true } }, status: 'active', is_active: true },
        meta: {},
        branches: [{ id: 'aria-n', slug: 'north', name: 'North', address: '', city: '', openNow: true, reservationsEnabled: true, latitude: 35.7, longitude: 51.41 }],
      },
    ],
    isLoading: false,
  }),
  useExtraGroups: () => ({ data: [] }),
  useAvailableSlots: () => ({ data: h.slots, isLoading: false }),
  useCreateReservation: () => ({ mutate: h.reserve, isPending: false }),
  useCreateOrder: () => ({ mutate: h.order, isPending: false }),
  usePublicBranch: () => ({ data: { id: 'aria-n', currency: 'IRT', checkout: h.checkout }, isLoading: false }),
  useMenuItems: () => ({
    data: { results: [
      { id: 'latte', name: 'Latte', price: 120, currency: 'IRR', available: true },
      { id: 'cake', name: 'Cake', price: 90, discounted_price: 80, currency: 'IRR', available: true },
      { id: 'gone', name: 'Sold out', price: 50, available: false },
    ] },
    isLoading: false,
  }),
}))
// No salon here takes appointments: stops book tables.
vi.mock('@/hooks/appointments', () => ({
  useAppointmentCatalog: () => ({ data: { enabled: false, auto_confirm: true, services: [], providers: [] }, isLoading: false }),
  useAppointmentTimes: () => ({ data: [], isLoading: false }),
  useRescheduleAppointment: () => ({ mutate: vi.fn(), isPending: false }),
  useBookAppointment: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/hooks/location', () => ({ useUserLocation: () => ({ location: { point: HOME, source: 'device' } }) }))
vi.mock('@/components/layout/Header', () => ({ Header: () => null }))
vi.mock('@/components/layout/Footer', () => ({ Footer: () => null }))
vi.mock('@/components/location/LocationChip', () => ({ LocationChip: () => null }))
vi.mock('@/components/location/DirectionsButton', () => ({ DirectionsButton: () => null }))
vi.mock('@/components/maps', () => ({ MapViewLazy: () => null }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@tanstack/react-query', async (orig) => ({ ...(await orig<object>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }))

const STOP: SheetStop = { taskId: 'task-1', tenantId: 'aria', tenantName: 'Cafe Aria', branchId: 'aria-n', branchName: 'North', arriveMin: 13 * 60 + 10 }

function wrap(ui: React.ReactNode, locale: 'en' | 'fa' = 'en') {
  return render(<NextIntlClientProvider locale={locale} messages={locale === 'fa' ? fa : en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>)
}

beforeEach(() => {
  h.auth.isAuthenticated = true
  h.slots = ['12:00', '13:00', '13:30', '19:00']
  h.reserve.mockReset()
  h.order.mockReset()
  h.checkout.payments = { cash: true, wallet: true, card: true, online: false, cashOnDelivery: false, default: 'cash' }
  h.checkout.orderTypes = { pickup: true, delivery: false, dineIn: true, default: 'pickup' }
  useDayPlanStore.setState({ tasks: [{ id: 'task-1', kind: 'business', label: 'Cafe Aria', tenantId: 'aria', branchId: 'aria-n' }], bookings: {}, saved: [] })
})

describe('booking helpers', () => {
  it('picks the first slot at or after the arrival, else the last one', () => {
    expect(slotForArrival(['19:00', '12:00', '13:30'], 13 * 60 + 10)).toBe('13:30')
    expect(slotForArrival(['12:00', '13:00'], 20 * 60)).toBe('13:00')
    expect(slotForArrival([], 600)).toBeNull()
  })

  it('ready at the arrival, or as soon as possible when it is too close', () => {
    const now = new Date(2026, 11, 8, 12, 0)
    expect(readyAtFor(13 * 60, now)?.getHours()).toBe(13)
    expect(readyAtFor(12 * 60 + 5, now)).toBeNull()
  })
})

describe('screen 4: reserve inside the route', () => {
  it('suggests the time you arrive, books it and pins the stop to it', async () => {
    const user = userEvent.setup()
    h.reserve.mockImplementation((_p, { onSuccess }) => onSuccess({ time: '13:30:00', confirmation_code: 'SAV-1', status: 'confirmed' }))
    const { ReserveSheet } = await import('@/components/plan/ReserveSheet')
    const onClose = vi.fn()
    wrap(<ReserveSheet stop={STOP} onClose={onClose} />)
    const picked = screen.getByRole('radio', { checked: true })
    expect(picked.textContent).toContain('13:30')
    expect(picked.textContent).toContain('when you arrive')
    await user.click(screen.getByRole('button', { name: 'More guests' }))
    await user.click(screen.getByRole('button', { name: 'Reserve for 13:30' }))
    expect(h.reserve.mock.calls[0]![0]).toMatchObject({ branch_id: 'aria-n', date: localDay(), time: '13:30', guests: 3, name: 'Sara K', phone_number: '09120000000' })
    const s = useDayPlanStore.getState()
    expect(s.bookings['task-1']).toEqual([expect.objectContaining({ kind: 'reservation', at: '13:30', ref: 'SAV-1' })])
    expect(s.tasks[0]!.at).toBe('13:30')
    expect(onClose).toHaveBeenCalled()
  })

  it('asks a signed-out visitor to sign in and come back to the route', async () => {
    h.auth.isAuthenticated = false
    const { ReserveSheet } = await import('@/components/plan/ReserveSheet')
    wrap(<ReserveSheet stop={STOP} onClose={vi.fn()} />)
    expect(screen.getByRole('link', { name: en.reservation.signIn }).getAttribute('href')).toBe('/login?redirect=%2Fplan')
  })

  it('says when no time is left', async () => {
    h.slots = []
    const { ReserveSheet } = await import('@/components/plan/ReserveSheet')
    wrap(<ReserveSheet stop={STOP} onClose={vi.fn()} />)
    expect(screen.getByTestId('reserve-no-slots')).toBeTruthy()
  })
})

describe('screen 5: order ready on arrival', () => {
  it('pickup with a ready time, paid at the counter', async () => {
    // Arrival is 23:50 today: pin the clock to the afternoon, or late at night
    // 23:50 is already "as soon as possible".
    vi.useFakeTimers({ toFake: ['Date'] })
    const afternoon = new Date(); afternoon.setHours(14, 0, 0, 0)
    vi.setSystemTime(afternoon)
    const user = userEvent.setup()
    h.order.mockImplementation((_p, { onSuccess }) => onSuccess({ order_number: '#3902', status: 'pending' }))
    const { OrderSheet } = await import('@/components/plan/OrderSheet')
    wrap(<OrderSheet stop={{ ...STOP, arriveMin: 23 * 60 + 50 }} menuHref="/aria/north/menu" onClose={vi.fn()} />)
    const menu = screen.getByTestId('order-menu')
    expect(within(menu).queryByText('Sold out')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Add Latte' }))
    await user.click(screen.getByRole('button', { name: 'Add Latte' }))
    await user.click(screen.getByRole('button', { name: 'Add Cake' }))
    expect(screen.getByTestId('order-ready-at').textContent).toMatch(/23:50/)
    await user.click(screen.getByRole('radio', { name: 'Pay from your wallet' }))
    // The total is in the items' currency, not the branch's (IRT here).
    await user.click(screen.getByRole('button', { name: 'Place order · 320 IRR' }))
    const payload = h.order.mock.calls[0]![0]
    expect(payload).toMatchObject({
      branch_id: 'aria-n',
      order_type: 'pickup',
      payment_method: 'wallet',
      items: [{ menu_item_id: 'latte', quantity: 2, extras: [] }, { menu_item_id: 'cake', quantity: 1, extras: [] }],
    })
    expect(new Date(payload.ready_at).getHours()).toBe(23)
    expect(useDayPlanStore.getState().bookings['task-1']![0]).toMatchObject({ kind: 'order', at: '23:50', ref: '#3902' })
    vi.useRealTimers()
  })

  it('no pickup here → points to the menu instead', async () => {
    h.checkout.orderTypes = { pickup: false, delivery: true, dineIn: true, default: 'delivery' }
    const { OrderSheet } = await import('@/components/plan/OrderSheet')
    wrap(<OrderSheet stop={STOP} menuHref="/aria/north/menu" onClose={vi.fn()} />)
    const box = screen.getByTestId('order-elsewhere')
    expect(within(box).getByRole('link').getAttribute('href')).toBe('/aria/north/menu')
  })

  it('no payment method we can take → points to the menu instead', async () => {
    h.checkout.payments = { cash: false, wallet: false, card: true, online: true, cashOnDelivery: false, default: 'card' }
    const { OrderSheet } = await import('@/components/plan/OrderSheet')
    wrap(<OrderSheet stop={STOP} menuHref="/aria/north/menu" onClose={vi.fn()} />)
    expect(screen.getByTestId('order-elsewhere').textContent).toMatch(/no way to pay/)
  })
})

describe('on the route page', () => {
  it('Reserve and Order open sheets on the same page; a booking shows on the stop', async () => {
    const user = userEvent.setup()
    useDayPlanStore.setState({
      bookings: { 'task-1': [{ kind: 'order', at: '13:10', ref: '#1', status: 'pending', day: localDay() }] },
    })
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    expect(screen.getByTestId('plan-stop-bookings').textContent).toContain('Order ready 13:10')
    const actions = screen.getByTestId('plan-stop-actions')
    await user.click(within(actions).getByRole('button', { name: 'Reserve' }))
    expect(screen.getByRole('dialog').textContent).toContain('Reserve at Cafe Aria')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(within(actions).getByRole('button', { name: 'Order' }))
    expect(screen.getByRole('dialog').textContent).toContain('Order from Cafe Aria')
  })

  it('renders the sheet in Persian', async () => {
    const { OrderSheet } = await import('@/components/plan/OrderSheet')
    wrap(<OrderSheet stop={STOP} menuHref="/m" onClose={vi.fn()} />, 'fa')
    expect(screen.getByRole('dialog').textContent).not.toMatch(/planner\./)
  })
})
