/**
 * Day route, screens 6–7: on the move (one stop at a time, timed from now)
 * and handing directions to a navigation app while the route stays here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import { handoffFor } from '@/lib/planner/handoff'
import { localDay } from '@/lib/planner/stop-booking'
import { useDayPlanStore } from '@/stores/day-plan-store'

const HOME = { lat: 35.7, lng: 51.4 }

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/plan',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/stores', () => ({ useAuthStore: (sel?: (s: object) => unknown) => (sel ? sel({ isAuthenticated: true, user: null }) : {}) }))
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
}))
// No salon here takes appointments: stops book tables.
vi.mock('@/hooks/appointments', () => ({
  useAppointmentCatalog: () => ({ data: { enabled: false, auto_confirm: true, services: [], providers: [] }, isLoading: false }),
  useAppointmentTimes: () => ({ data: [], isLoading: false }),
  useRescheduleAppointment: () => ({ mutate: vi.fn(), isPending: false }),
  useBookAppointment: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/hooks/loyalty', () => ({ useMyClubs: () => ({ data: [] }) }))
vi.mock('@/hooks/location', () => ({ useUserLocation: () => ({ location: { point: HOME, source: 'device' } }) }))
vi.mock('@/components/layout/Header', () => ({ Header: () => null }))
vi.mock('@/components/layout/Footer', () => ({ Footer: () => null }))
vi.mock('@/components/location/LocationChip', () => ({ LocationChip: () => null }))
vi.mock('@/components/location/DirectionsButton', () => ({ DirectionsButton: () => null }))
vi.mock('@/components/maps', () => ({ MapViewLazy: () => null }))
vi.mock('@/components/plan/PlacePicker', () => ({ PlacePicker: () => null }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

function wrap(ui: React.ReactNode, locale: 'en' | 'fa' = 'en') {
  return render(<NextIntlClientProvider locale={locale} messages={locale === 'fa' ? fa : en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>)
}

beforeEach(() => {
  useDayPlanStore.setState({
    tasks: [
      { id: 't-aria', kind: 'business', label: 'Cafe Aria', tenantId: 'aria', branchId: 'aria-n' },
      { id: 't-sol', kind: 'business', label: 'Bistro Sol', tenantId: 'bistro', branchId: 'sol-1' },
    ],
    bookings: {},
    saved: [],
    moving: false,
    progress: null,
    optimizeOrder: true,
    returnToStart: false,
  })
})

describe('hand-off links', () => {
  const stops = [
    { point: { lat: 35.7, lng: 51.41 }, label: 'A' },
    { point: { lat: 35.71, lng: 51.42 }, label: 'B' },
    { point: { lat: 35.72, lng: 51.43 }, label: 'C' },
  ]
  it('Google takes every stop in order', () => {
    const h = handoffFor('google', stops, 'drive')!
    expect(h.stops).toBe(3)
    expect(h.url).toContain('destination=35.72,51.43')
    expect(decodeURIComponent(h.url)).toContain('waypoints=35.7,51.41|35.71,51.42')
  })
  it('other apps get the next stop only', () => {
    const h = handoffFor('waze', stops, 'drive')!
    expect(h.stops).toBe(1)
    expect(h.url).toContain('ll=35.7,51.41')
    expect(handoffFor('neshan', stops, 'drive')!.stops).toBe(1)
  })
  it('nothing left → no link', () => {
    expect(handoffFor('google', [], 'drive')).toBeNull()
  })
})

describe('progress in the store', () => {
  it('keeps today’s progress, forgets another day’s, and drops removed stops', () => {
    const s = useDayPlanStore.getState()
    s.markDone('t-aria', '2026-12-07')
    s.startMoving('2026-12-08')
    expect(useDayPlanStore.getState().progress).toMatchObject({ day: '2026-12-08', done: [] })
    useDayPlanStore.getState().markDone('t-aria', '2026-12-08')
    useDayPlanStore.getState().stopMoving()
    useDayPlanStore.getState().startMoving('2026-12-08')
    expect(useDayPlanStore.getState().progress?.done).toEqual(['t-aria'])
    useDayPlanStore.getState().removeTask('t-aria')
    expect(useDayPlanStore.getState().progress?.done).toEqual([])
  })
})

describe('screen 6: on the move', () => {
  it('one stop at a time, with its actions, until the route is done', async () => {
    const user = userEvent.setup()
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    await user.click(await screen.findByRole('button', { name: 'Start route' }))

    const moving = screen.getByTestId('plan-moving')
    expect(within(moving).getByRole('heading', { name: 'Stop 1 of 2' })).toBeTruthy()
    const next = screen.getByTestId('move-next')
    expect(next.textContent).toContain('Cafe Aria')
    expect(screen.getByTestId('move-eta').textContent).toMatch(/^\d\d:\d\d$/)
    const actions = within(screen.getByTestId('move-actions'))
    expect(actions.getByRole('button', { name: 'Order' })).toBeTruthy()
    expect(actions.getByRole('link', { name: 'Call' }).getAttribute('href')).toContain('tel:')
    expect(screen.getByTestId('move-later').textContent).toContain('Bistro Sol')

    await user.click(screen.getByRole('button', { name: 'Done here, next stop' }))
    expect(screen.getByRole('heading', { name: 'Stop 2 of 2' })).toBeTruthy()
    expect(screen.getByTestId('move-next').textContent).toContain('Bistro Sol')
    expect(useDayPlanStore.getState().progress).toMatchObject({ day: localDay(), done: ['t-aria'] })

    // Undo puts the stop back.
    await user.click(screen.getByText('Done (1)'))
    await user.click(screen.getByRole('button', { name: 'Undo done for Cafe Aria' }))
    expect(screen.getByTestId('move-next').textContent).toContain('Cafe Aria')

    await user.click(screen.getByRole('button', { name: 'Done here, next stop' }))
    await user.click(screen.getByRole('button', { name: 'Done here, next stop' }))
    expect(screen.getByTestId('day-summary').textContent).toContain('2 stops done')
    await user.click(screen.getByRole('button', { name: 'End route' }))
    expect(useDayPlanStore.getState().tasks).toEqual([])
  })

  it('"Whole route" goes back to the overview, which offers to continue', async () => {
    const user = userEvent.setup()
    useDayPlanStore.setState({ moving: true, progress: { day: localDay(), done: ['t-aria'] } })
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    await user.click(await screen.findByRole('button', { name: 'Whole route' }))
    expect(screen.queryByTestId('plan-moving')).toBeNull()
    expect(screen.getByRole('button', { name: 'Continue route' })).toBeTruthy()
  })

  it('renders in Persian without missing strings', async () => {
    useDayPlanStore.setState({ moving: true, progress: { day: localDay(), done: [] } })
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />, 'fa')
    const moving = await screen.findByTestId('plan-moving')
    expect(moving.textContent).toMatch(/ایستگاه \S+ از \S+/)
    expect(moving.textContent).not.toMatch(/planner\./)
  })
})

describe('screen 7: navigation-app hand-off', () => {
  it('says how much of the route each app takes, and only what is left', async () => {
    const user = userEvent.setup()
    useDayPlanStore.setState({ moving: true, progress: { day: localDay(), done: [] } })
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    await user.click(await screen.findByRole('button', { name: 'Directions' }))
    const sheet = screen.getByTestId('handoff-sheet')
    const google = sheet.querySelector('[data-nav-app="google"]')!
    expect(google.textContent).toContain('All 2 stops, in order')
    expect(sheet.querySelector('[data-nav-app="waze"]')!.textContent).toContain('Next stop only: Cafe Aria')
    expect(screen.getByRole('dialog').textContent).toContain('stay in Samoon')
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Done here, next stop' }))
    await user.click(screen.getByRole('button', { name: 'Directions' }))
    const google2 = screen.getByTestId('handoff-sheet').querySelector('[data-nav-app="google"]')!
    expect(google2.textContent).toContain('Next stop only: Bistro Sol')
    expect(google2.getAttribute('href')).toContain('destination=35.7,51.46')
  })

  it('the overview opens the same sheet for the whole route', async () => {
    const user = userEvent.setup()
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    await user.click(await screen.findByRole('button', { name: 'Navigation app' }))
    expect(screen.getByTestId('handoff-sheet').querySelector('[data-nav-app="google"]')!.textContent).toContain('All 2 stops')
  })
})
