/**
 * Day-route alerts (phase 1): the server's copy of the route while the
 * customer is on it, the "time to go" lead picker, and opening the page
 * from an alert (?stop= / ?move=).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import { routeAlertPayload } from '@/lib/planner/route-alerts'
import type { PlannedStop } from '@/lib/planner/plan'
import { useDayPlanStore } from '@/stores/day-plan-store'

const NOW = new Date(2026, 11, 8, 13, 0)
const DAY = '2026-12-08'
const ORDER_ID = '3f1c2b9a-7d4e-4a51-9c3b-2e8f6a1d0b7c'

const h = vi.hoisted(() => ({
  auth: true,
  params: new URLSearchParams(),
  replace: vi.fn(),
  save: vi.fn(),
  end: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: h.replace, back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/plan',
  useSearchParams: () => h.params,
}))
vi.mock('@/stores', () => ({
  useAuthStore: (sel?: (s: object) => unknown) => {
    const s = { isAuthenticated: h.auth, user: h.auth ? { id: 'u1' } : null }
    return sel ? sel(s) : s
  },
}))
vi.mock('@/services/day-route.service', () => ({ dayRouteService: { save: h.save, end: h.end } }))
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
  useAvailableSlots: () => ({ data: ['13:30', '14:00'], isLoading: false }),
  useRescheduleReservation: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/hooks/appointments', () => ({
  useAppointmentCatalog: () => ({ data: { enabled: false, auto_confirm: true, services: [], providers: [] }, isLoading: false }),
  useAppointmentTimes: () => ({ data: [], isLoading: false }),
  useRescheduleAppointment: () => ({ mutate: vi.fn(), isPending: false }),
  useBookAppointment: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/hooks/loyalty', () => ({ useMyClubs: () => ({ data: [] }) }))
vi.mock('@/hooks/location', () => ({ useUserLocation: () => ({ location: { point: { lat: 35.7, lng: 51.4 }, source: 'device' } }) }))
vi.mock('@/components/layout/Header', () => ({ Header: () => null }))
vi.mock('@/components/layout/Footer', () => ({ Footer: () => null }))
vi.mock('@/components/location/LocationChip', () => ({ LocationChip: () => null }))
vi.mock('@/components/location/DirectionsButton', () => ({ DirectionsButton: () => null }))
vi.mock('@/components/maps', () => ({ MapViewLazy: () => null }))
vi.mock('@/components/plan/PlacePicker', () => ({ PlacePicker: () => null }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@tanstack/react-query', async (orig) => ({ ...(await orig<object>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }))

async function page() {
  const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
  return render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">
      <PlanClientPage />
    </NextIntlClientProvider>,
  )
}

/** Longer than the hook's debounce. */
const settle = () => new Promise((r) => setTimeout(r, 1800))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  window.localStorage.clear()
  h.auth = true
  h.params = new URLSearchParams()
  h.replace.mockReset()
  h.save.mockReset().mockResolvedValue(undefined)
  h.end.mockReset().mockResolvedValue(undefined)
  useDayPlanStore.setState({
    tasks: [
      { id: 't-aria', kind: 'business', label: 'Cafe Aria', tenantId: 'aria', branchId: 'aria-n' },
      { id: 't-sol', kind: 'business', label: 'Bistro Sol', tenantId: 'bistro', branchId: 'sol-1' },
    ],
    bookings: {
      't-aria': [{ kind: 'order', at: '', ref: 'A-1', status: 'pending', day: DAY, id: ORDER_ID }],
    },
    saved: [],
    moving: true,
    progress: { day: DAY, done: [], doneAt: {}, startedAt: NOW.toISOString(), here: null },
    optimizeOrder: true,
    returnToStart: false,
    alertLead: 10,
  })
})
afterEach(() => vi.useRealTimers())

describe('what the server keeps', () => {
  const stop = (taskId: string, startAt: number, travelMin: number, branchId: string) =>
    ({ taskId, startAt, travelMin, candidate: { tenantName: `Place ${taskId}`, branchId } }) as unknown as PlannedStop

  it('planned times, own bookings with ids only, and no location', () => {
    const { payload } = routeAlertPayload({
      day: DAY, lead: 15, here: null, tz: 'Asia/Tehran',
      stops: [stop('a', 800.4, 14.6, ORDER_ID), stop('b', 900, 20, 'not-a-uuid')],
      bookings: {
        a: [
          { kind: 'order', at: '', ref: '1', status: 'pending', day: DAY, id: ORDER_ID },
          { kind: 'reservation', at: '13:00', ref: '2', status: 'confirmed', day: DAY },
          { kind: 'order', at: '', ref: '3', status: 'pending', day: '2026-12-07', id: ORDER_ID },
        ],
      },
    })
    expect(payload).toEqual({
      day: DAY, tz: 'Asia/Tehran', lead_minutes: 15,
      stops: [
        { task_id: 'a', place: 'Place a', branch_id: ORDER_ID, arrive_min: 800, leave_min: 785, travel_min: 15, bookings: [{ kind: 'order', id: ORDER_ID }] },
        { task_id: 'b', place: 'Place b', branch_id: null, arrive_min: 900, leave_min: 880, travel_min: 20, bookings: [] },
      ],
    })
    expect(JSON.stringify(payload)).not.toMatch(/lat|lng|point/)
  })

  it('the signature leaves the times out but not what happened', () => {
    const base = { day: DAY, lead: 10, here: null, bookings: {}, tz: 'Asia/Tehran' }
    const sig = (over: object) => routeAlertPayload({ ...base, stops: [stop('a', 800, 10, '')], ...over }).signature
    expect(sig({ stops: [stop('a', 812, 10, '')] })).toBe(sig({}))
    expect(sig({ here: 'a' })).not.toBe(sig({}))
    expect(sig({ lead: 5 })).not.toBe(sig({}))
    expect(sig({ bookings: { a: [{ kind: 'reservation', at: '14:00', ref: 'x', status: 'confirmed', day: DAY }] } })).not.toBe(sig({}))
  })
})

describe('on the move, signed in', () => {
  it('sends the route once, again when the lead changes, and deletes it on ending', async () => {
    const user = userEvent.setup()
    await page()
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1), { timeout: 3000 })
    const sent = h.save.mock.calls[0]![0]
    expect(sent).toMatchObject({ day: DAY, lead_minutes: 10 })
    expect(sent.stops.map((s: { task_id: string }) => s.task_id)).toEqual(['t-aria', 't-sol'])
    expect(sent.stops[0].bookings).toEqual([{ kind: 'order', id: ORDER_ID }])
    expect(sent.stops[0].leave_min).toBe(sent.stops[0].arrive_min - sent.stops[0].travel_min)

    const picker = screen.getByTestId('route-alerts')
    expect(within(picker).getByRole('button', { name: '10 min before' }).getAttribute('aria-pressed')).toBe('true')
    await user.click(within(picker).getByRole('button', { name: '15 min before' }))
    expect(useDayPlanStore.getState().alertLead).toBe(15)
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2), { timeout: 3000 })
    expect(h.save.mock.calls[1]![0].lead_minutes).toBe(15)

    await user.click(screen.getByRole('button', { name: 'Whole route' }))
    await waitFor(() => expect(h.end).toHaveBeenCalledTimes(1))
  })

  it('a reload with nothing changed does not send it again', async () => {
    const first = await page()
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1), { timeout: 3000 })
    first.unmount()
    await page()
    await screen.findByTestId('move-next')
    await settle()
    expect(h.save).toHaveBeenCalledTimes(1)
  })

  it('a stop done sends what is left; the last one done deletes it', async () => {
    const user = userEvent.setup()
    await page()
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1), { timeout: 3000 })
    await user.click(within(screen.getByTestId('move-next')).getByRole('button', { name: /done/i }))
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2), { timeout: 3000 })
    expect(h.save.mock.calls[1]![0].stops.map((s: { task_id: string }) => s.task_id)).toEqual(['t-sol'])
    await user.click(within(screen.getByTestId('move-next')).getByRole('button', { name: /done/i }))
    await waitFor(() => expect(h.end).toHaveBeenCalledTimes(1))
  })
})

describe('a guest', () => {
  it('is offered to sign in and nothing is sent', async () => {
    h.auth = false
    await page()
    const hint = await screen.findByTestId('route-alerts-guest')
    expect(within(hint).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login?redirect=%2Fplan')
    expect(screen.queryByTestId('route-alerts')).toBeNull()
    await settle()
    expect(h.save).not.toHaveBeenCalled()
  })
})

describe('opened from an alert', () => {
  it('?move= opens "move it" for that stop’s table', async () => {
    useDayPlanStore.setState({
      bookings: { 't-sol': [{ kind: 'reservation', at: '14:30', ref: 'SAV-9', status: 'confirmed', day: DAY, id: 'r9', guests: 2 }] },
    })
    h.params = new URLSearchParams('move=t-sol')
    await page()
    expect(await screen.findByTestId('move-booking')).toBeTruthy()
    expect(h.replace).toHaveBeenCalledWith('/plan', { scroll: false })
  })

  it('?stop= shows that stop highlighted', async () => {
    h.params = new URLSearchParams('stop=t-sol')
    await page()
    await waitFor(() => expect(document.getElementById('move-stop-t-sol')?.getAttribute('data-focus')).toBe('true'))
    expect(h.replace).toHaveBeenCalledWith('/plan', { scroll: false })
  })
})
