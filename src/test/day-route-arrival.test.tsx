/**
 * Day route, screens 8–10: "here?" when back near a stop, running late for
 * a booked table (move it), and the end-of-day summary.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import { planFromHere } from '@/lib/planner/live'
import type { PlanOptions, PlanTask } from '@/lib/planner/plan'
import { useDayPlanStore } from '@/stores/day-plan-store'

const NOW = new Date(2026, 11, 8, 13, 0)
const DAY = '2026-12-08'

const h = vi.hoisted(() => ({
  point: { lat: 35.7, lng: 51.4 },
  slots: ['12:00', '13:30', '14:00'] as string[],
  reschedule: vi.fn(),
  clubs: [] as { tenant_id: string; business_name: string; points: number; earned_since?: number }[],
  since: undefined as string | undefined,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/plan',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/stores', () => ({ useAuthStore: (sel?: (s: object) => unknown) => { const s = { isAuthenticated: true, user: null }; return sel ? sel(s) : s } }))
vi.mock('@/hooks', () => ({
  useDiscover: () => ({
    data: [
      {
        tenant: { id: 'aria', slug: 'aria', name: 'Cafe Aria', businessTypes: ['cafe'], settings: { featureFlags: { 'menu.enabled': true, 'ordering.enabled': true } }, status: 'active', is_active: true },
        meta: {},
        branches: [{ id: 'aria-n', slug: 'north', name: 'North', address: '', city: '', openNow: true, reservationsEnabled: true, latitude: 35.7, longitude: 51.41, phone_number: '021000' }],
      },
      {
        tenant: { id: 'bistro', slug: 'bistro', name: 'Bistro Sol', businessTypes: ['restaurant'], settings: { featureFlags: { 'menu.enabled': true } }, status: 'active', is_active: true },
        meta: {},
        branches: [{ id: 'sol-1', slug: 'main', name: 'Main', address: '', city: '', openNow: true, reservationsEnabled: false, latitude: 35.7, longitude: 51.46 }],
      },
    ],
    isLoading: false,
  }),
  useAvailableSlots: () => ({ data: h.slots, isLoading: false }),
  useRescheduleReservation: () => ({ mutate: h.reschedule, isPending: false }),
}))
// No salon here takes appointments: stops book tables.
vi.mock('@/hooks/appointments', () => ({
  useAppointmentCatalog: () => ({ data: { enabled: false, auto_confirm: true, services: [], providers: [] }, isLoading: false }),
  useAppointmentTimes: () => ({ data: [], isLoading: false }),
  useRescheduleAppointment: () => ({ mutate: vi.fn(), isPending: false }),
  useBookAppointment: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/hooks/loyalty', () => ({
  useMyClubs: (_enabled: boolean, since?: string) => {
    h.since = since
    return { data: h.clubs }
  },
}))
vi.mock('@/hooks/location', () => ({ useUserLocation: () => ({ location: { point: h.point, source: 'device' } }) }))
vi.mock('@/components/layout/Header', () => ({ Header: () => null }))
vi.mock('@/components/layout/Footer', () => ({ Footer: () => null }))
vi.mock('@/components/location/LocationChip', () => ({ LocationChip: () => null }))
vi.mock('@/components/location/DirectionsButton', () => ({ DirectionsButton: () => null }))
vi.mock('@/components/maps', () => ({ MapViewLazy: () => null }))
vi.mock('@/components/plan/PlacePicker', () => ({ PlacePicker: () => null }))
vi.mock('@/components/reviews/WriteReviewForm', () => ({
  WriteReviewForm: ({ tenantId, onDone }: { tenantId: string; onDone: () => void }) => (
    <button type="button" onClick={onDone}>post review for {tenantId}</button>
  ),
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@tanstack/react-query', async (orig) => ({ ...(await orig<object>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }))

function wrap(ui: React.ReactNode, locale: 'en' | 'fa' = 'en') {
  return render(<NextIntlClientProvider locale={locale} messages={locale === 'fa' ? fa : en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>)
}

async function page(locale: 'en' | 'fa' = 'en') {
  const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
  return wrap(<PlanClientPage />, locale)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  h.clubs = []
  h.point = { lat: 35.7, lng: 51.4 }
  h.reschedule.mockReset()
  useDayPlanStore.setState({
    tasks: [
      { id: 't-aria', kind: 'business', label: 'Cafe Aria', tenantId: 'aria', branchId: 'aria-n' },
      { id: 't-sol', kind: 'business', label: 'Bistro Sol', tenantId: 'bistro', branchId: 'sol-1' },
    ],
    bookings: {},
    saved: [],
    moving: true,
    progress: { day: DAY, done: [], doneAt: {}, startedAt: new Date(2026, 11, 8, 12, 0).toISOString(), here: null },
    optimizeOrder: true,
    returnToStart: false,
  })
})
afterEach(() => vi.useRealTimers())

describe('planning from here', () => {
  const opts: PlanOptions = { start: { lat: 35.7, lng: 51.4 }, startMin: 13 * 60, weekday: 2, travelMode: 'drive', optimizeOrder: true, returnToStart: false }
  const task = (at: number | null): PlanTask => ({
    id: 'a', label: 'A', durationMin: 30, at,
    candidates: [{ id: 'c', tenantId: 't', tenantName: 'A', branchId: 'b', branchName: 'B', point: { lat: 35.7, lng: 51.43 } }],
  })
  it('a booked time that can no longer be reached stays on the route, marked late', () => {
    const live = planFromHere([task(12 * 60 + 40)], opts)!
    expect(live.plan.stops.map((s) => s.taskId)).toEqual(['a'])
    expect(live.late.a!.at).toBe(12 * 60 + 40)
    expect(live.late.a!.eta).toBeGreaterThan(13 * 60)
  })
  it('on time → not late', () => {
    expect(planFromHere([task(14 * 60)], opts)!.late).toEqual({})
  })
})

describe('screen 8: back near the stop', () => {
  beforeEach(() => {
    h.point = { lat: 35.7, lng: 51.4095 } // ~45 m from Cafe Aria
    useDayPlanStore.setState({ bookings: { 't-aria': [{ kind: 'order', at: '13:05', ref: '#3902', status: 'pending', day: DAY }] } })
  })

  it('asks "here?"; once there, shows the order number for the counter', async () => {
    const user = userEvent.setup()
    await page()
    const ask = await screen.findByTestId('move-arrived')
    expect(ask.textContent).toContain('Are you at Cafe Aria?')
    await user.click(within(ask).getByRole('button', { name: "I'm here" }))
    expect(screen.getByTestId('move-here')).toBeTruthy()
    expect(screen.getByTestId('move-show-staff').textContent).toContain('#3902')
    expect(screen.queryByRole('button', { name: 'Directions' })).toBeNull()
    expect(useDayPlanStore.getState().progress?.here).toBe('t-aria')
    // Done here clears it for the next stop.
    await user.click(screen.getByRole('button', { name: 'Done here, next stop' }))
    expect(useDayPlanStore.getState().progress?.here).toBeNull()
    expect(screen.getByTestId('move-next').textContent).toContain('Bistro Sol')
  })

  it('"Not yet" hides the question; the stop can still be marked by hand', async () => {
    const user = userEvent.setup()
    await page()
    await user.click(await screen.findByRole('button', { name: 'Not yet' }))
    expect(screen.queryByTestId('move-arrived')).toBeNull()
    await user.click(screen.getByRole('button', { name: "I'm already here" }))
    expect(screen.getByTestId('move-here')).toBeTruthy()
  })

  it('far away → no question', async () => {
    h.point = { lat: 35.7, lng: 51.4 }
    await page()
    await screen.findByTestId('move-next')
    expect(screen.queryByTestId('move-arrived')).toBeNull()
  })
})

describe('screen 9: late for a booked table', () => {
  beforeEach(() => {
    useDayPlanStore.setState({
      tasks: [
        { id: 't-aria', kind: 'business', label: 'Cafe Aria', tenantId: 'aria', branchId: 'aria-n', at: '12:40' },
        { id: 't-sol', kind: 'business', label: 'Bistro Sol', tenantId: 'bistro', branchId: 'sol-1' },
      ],
      bookings: { 't-aria': [{ kind: 'reservation', at: '12:40', ref: 'SAV-1', status: 'confirmed', day: DAY, id: 'r1', guests: 2 }] },
    })
  })

  it('keeps the stop, says how late, and moves the same booking', async () => {
    const user = userEvent.setup()
    h.reschedule.mockImplementation((_v, { onSuccess }) => onSuccess({ id: 'r1', time: '13:30:00', status: 'confirmed' }))
    await page()
    const late = await screen.findByTestId('move-late')
    expect(late.textContent).toMatch(/Your table is at 12:40; you'll get there about 13:\d\d/)
    expect(within(late).getByRole('link', { name: 'Call them' }).getAttribute('href')).toContain('tel:')
    await user.click(within(late).getByRole('button', { name: 'Move my table' }))
    const sheet = screen.getByTestId('move-booking')
    // Only times still reachable; the one after arrival is picked.
    expect(within(sheet).queryByRole('radio', { name: /12:00/ })).toBeNull()
    expect(within(sheet).getByRole('radio', { checked: true }).textContent).toContain('13:30')
    await user.click(within(sheet).getByRole('button', { name: 'Move to 13:30' }))
    expect(h.reschedule.mock.calls[0]![0]).toEqual({ id: 'r1', time: '13:30' })
    const s = useDayPlanStore.getState()
    expect(s.bookings['t-aria']![0]).toMatchObject({ at: '13:30', ref: 'SAV-1' })
    expect(s.tasks[0]!.at).toBe('13:30')
    expect(screen.queryByTestId('move-late')).toBeNull()
  })

  it('a later stop that will be late gets a chip', async () => {
    useDayPlanStore.setState({
      tasks: [
        { id: 't-aria', kind: 'business', label: 'Cafe Aria', tenantId: 'aria', branchId: 'aria-n' },
        { id: 't-sol', kind: 'business', label: 'Bistro Sol', tenantId: 'bistro', branchId: 'sol-1', at: '13:05' },
      ],
      bookings: {},
    })
    await page()
    const later = await screen.findByTestId('move-later')
    expect(later.textContent).toContain('late')
  })
})

describe('screen 10: end of the day', () => {
  beforeEach(() => {
    useDayPlanStore.setState({
      progress: {
        day: DAY, done: ['t-aria', 't-sol'], here: null, startedAt: new Date(2026, 11, 8, 12, 0).toISOString(),
        doneAt: { 't-aria': new Date(2026, 11, 8, 12, 30).toISOString(), 't-sol': new Date(2026, 11, 8, 13, 0).toISOString() },
      },
      bookings: { 't-aria': [{ kind: 'order', at: '12:20', ref: '#3902', status: 'ready', day: DAY }] },
    })
  })

  it('what was done, a review for each place, save and end', async () => {
    const user = userEvent.setup()
    await page()
    const summary = await screen.findByTestId('day-summary')
    expect(summary.textContent).toContain('2 stops done')
    expect(summary.textContent).toContain('12:00 – 13:00')
    expect(screen.getByTestId('summary-counts').textContent).toBe('1 order')
    const rows = screen.getAllByTestId('summary-row')
    // the order number is a left-to-right island (LRI … PDI)
    expect(rows[0]!.textContent).toContain('Order \u2066#3902\u2069')
    expect(rows[0]!.textContent).toContain('North')
    // No club points earned today: no points card.
    expect(screen.queryByTestId('summary-points')).toBeNull()

    await user.click(within(rows[0]!).getByRole('button', { name: 'Review Cafe Aria' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'post review for aria' }))
    expect(screen.getAllByTestId('summary-row')[0]!.textContent).toContain('Thanks for your review!')

    await user.click(screen.getByRole('button', { name: 'Save this route' }))
    expect(useDayPlanStore.getState().saved).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'End route' }))
    expect(useDayPlanStore.getState().tasks).toEqual([])
  })

  it('renders in Persian without missing strings', async () => {
    h.clubs = [{ tenant_id: 'aria', business_name: 'Cafe Aria', points: 640, earned_since: 120 }]
    await page('fa')
    const summary = await screen.findByTestId('day-summary')
    expect(summary.textContent).not.toMatch(/planner\./)
    expect(summary.textContent).toMatch(/ایستگاه انجام شد/)
    expect(screen.getByTestId('summary-points').textContent).toContain('+۱۲۰ امتیاز')
  })

  it('shows the club points earned on the way, counted from the start of the route', async () => {
    h.clubs = [
      { tenant_id: 'aria', business_name: 'Cafe Aria', points: 640, earned_since: 120 },
      { tenant_id: 'old', business_name: 'Elsewhere', points: 90, earned_since: 0 },
    ]
    await page()
    const card = await screen.findByTestId('summary-points')
    expect(card.textContent).toContain('Cafe Aria')
    expect(card.textContent).toContain('+120 points')
    expect(card.textContent).toContain('Balance: 640 points')
    expect(card.textContent).not.toContain('Elsewhere')
    expect(within(card).getByRole('link', { name: 'See my clubs' }).getAttribute('href')).toBe('/dashboard/loyalty')
    // The route's start when it is recent, else today's midnight; never further back.
    expect(Date.now() - new Date(h.since!).getTime()).toBeLessThan(2 * 86_400_000)
  })
})
