/**
 * Day route, screens 1–3: the customer picks places (no guessing), adds a
 * branch from its page, sees the route bar, and each stop offers only what
 * its business has switched on.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { stopActions } from '@/lib/planner/stop-actions'
import { candidatesForTask } from '@/lib/planner/candidates'
import { useDayPlanStore } from '@/stores/day-plan-store'
import { routeBarHidden } from '@/components/plan/RouteBar'
import type { DiscoverItem } from '@/lib/discover-adapter'

const HOME = { lat: 35.7, lng: 51.4 }
const east = (km: number) => ({ latitude: HOME.lat, longitude: HOME.lng + km / (111.32 * Math.cos((HOME.lat * Math.PI) / 180)) })

function item(id: string, name: string, type: string, flags: Record<string, boolean>, branches: Array<Record<string, unknown>>): DiscoverItem {
  return {
    tenant: { id, slug: id, name, businessTypes: [type], settings: { featureFlags: flags }, status: 'active', is_active: true },
    meta: {},
    branches: branches.map((b) => ({ address: '', city: 'Tehran', openNow: true, ...b })),
  } as unknown as DiscoverItem
}

const ITEMS: DiscoverItem[] = [
  item('aria', 'Cafe Aria', 'cafe', { 'ordering.enabled': true }, [
    { id: 'aria-n', slug: 'north', name: 'North', reservationsEnabled: true, phone_number: '021 1234', ...east(1) },
    { id: 'aria-s', slug: 'south', name: 'South', ...east(6) },
  ]),
  item('rose', 'Rose Salon', 'beauty_salon', { 'menu.enabled': false }, [{ id: 'rose-1', slug: 'one', name: 'One', ...east(3) }]),
  item('napl', 'Pizza Napoli', 'restaurant', {}, [
    { id: 'napl-1', slug: 'one', name: 'One', ...east(2) },
    { id: 'napl-x', slug: 'nopin', name: 'No pin' },
  ]),
]

let pathname = '/plan'
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks', () => ({ useDiscover: () => ({ data: ITEMS, isLoading: false }) }))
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
vi.mock('@/components/location/DirectionsButton', () => ({ DirectionsButton: () => <button type="button">Directions</button> }))
vi.mock('@/components/maps', () => ({ MapViewLazy: () => <div data-testid="map" /> }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

function wrap(ui: React.ReactNode, locale: 'en' | 'fa' | 'ar' = 'en') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ en, fa, ar }[locale]} timeZone="Asia/Tehran"><QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider></NextIntlClientProvider>,
  )
}

beforeEach(() => {
  useDayPlanStore.setState({ tasks: [], saved: [], optimizeOrder: true, returnToStart: false })
  pathname = '/plan'
})

describe('stop actions follow what the business switched on', () => {
  const biz = (type: string, flags: Record<string, boolean>, status = 'active') =>
    ({ slug: 'b', businessTypes: [type], settings: { featureFlags: flags }, status }) as never

  it('ordering on → order; reservations by the branch switch; phone → call', () => {
    const [aria] = ITEMS
    const tenant = { ...aria!.tenant, settings: { featureFlags: { 'menu.enabled': true, 'ordering.enabled': true } } } as never
    expect(stopActions(tenant, aria!.branches[0]!)).toEqual([
      { kind: 'order', href: '/aria/north/menu' },
      { kind: 'reserve', href: '/aria/north/reservation' },
      { kind: 'call', href: 'tel:0211234' },
    ])
    expect(stopActions(tenant, aria!.branches[1]!).map((a) => a.kind)).toEqual(['order'])
  })

  it('same rules as the business page: no ordering → menu; menu off → nothing; no cart → no order', () => {
    expect(stopActions(biz('cafe', { 'menu.enabled': true, 'ordering.enabled': false }), { slug: 'one' }).map((a) => a.kind)).toEqual(['menu'])
    expect(stopActions(biz('cafe', { 'menu.enabled': false }), { slug: 'one' })).toEqual([])
    expect(stopActions(biz('beauty_salon', { 'menu.enabled': true, 'ordering.enabled': true }), { slug: 'one' }).map((a) => a.kind)).toEqual(['menu'])
    // The branch's own switch wins over the business flag.
    expect(stopActions(biz('cafe', { 'menu.enabled': true, 'ordering.enabled': true }), { slug: 'one', orderingEnabled: false }).map((a) => a.kind)).toEqual(['menu'])
  })
})

describe('picked places', () => {
  it('a picked branch is the only candidate for its stop', () => {
    const spec = { id: 's', kind: 'business' as const, label: 'Cafe Aria', tenantId: 'aria', branchId: 'aria-s' }
    expect(candidatesForTask(ITEMS as never, spec, HOME).map((c) => c.branchId)).toEqual(['aria-s'])
    // Kept even when the start (e.g. an approximate location) is far away.
    expect(candidatesForTask(ITEMS as never, spec, { lat: 40.7, lng: -74 }).map((c) => c.branchId)).toEqual(['aria-s'])
  })

  it('the store adds a branch once, saves and reloads a route', () => {
    const s = useDayPlanStore.getState()
    expect(s.addPlace({ tenantId: 'aria', tenantName: 'Cafe Aria', branchId: 'aria-n' })).toBe(true)
    expect(useDayPlanStore.getState().addPlace({ tenantId: 'aria', tenantName: 'Cafe Aria', branchId: 'aria-n' })).toBe(false)
    useDayPlanStore.getState().saveRoute()
    useDayPlanStore.getState().saveRoute()
    expect(useDayPlanStore.getState().saved).toHaveLength(1)
    useDayPlanStore.getState().clear()
    useDayPlanStore.getState().loadRoute(useDayPlanStore.getState().saved[0]!.id)
    expect(useDayPlanStore.getState().tasks.map((t) => t.branchId)).toEqual(['aria-n'])
  })
})

describe('screen 1: start without typing', () => {
  it('a kind of place lists the nearest ones; Add puts that branch in the route', async () => {
    const user = userEvent.setup()
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    expect(screen.getByTestId('plan-start')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Café|Cafe/i, pressed: false }))
    const rows = within(screen.getByTestId('plan-place-results')).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('North'), expect.stringContaining('South')])
    await user.click(screen.getByRole('button', { name: "Add Cafe Aria · North to today's route" }))
    expect(useDayPlanStore.getState().tasks[0]).toMatchObject({ kind: 'business', branchId: 'aria-n' })
  })

  it('search by name skips branches without a pin', async () => {
    const user = userEvent.setup()
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    await user.type(screen.getByRole('searchbox'), 'napoli')
    const rows = within(screen.getByTestId('plan-place-results')).getAllByRole('listitem')
    expect(rows).toHaveLength(1)
    expect(rows[0]!.textContent).toContain('One')
  })

  it('offers saved routes', async () => {
    useDayPlanStore.setState({ saved: [{ id: 'r1', savedAt: '', tasks: [{ id: 'a', kind: 'business', label: 'Cafe Aria', tenantId: 'aria', branchId: 'aria-n' }] }] })
    const user = userEvent.setup()
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    await user.click(within(screen.getByTestId('plan-saved-routes')).getByText('Cafe Aria'))
    expect(useDayPlanStore.getState().tasks).toHaveLength(1)
  })
})

describe('screen 3: the route', () => {
  it('each stop shows its own business actions', async () => {
    const s = useDayPlanStore.getState()
    s.addPlace({ tenantId: 'aria', tenantName: 'Cafe Aria', branchId: 'aria-n' })
    s.addPlace({ tenantId: 'rose', tenantName: 'Rose Salon', branchId: 'rose-1' })
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />)
    const stops = screen.getAllByTestId('plan-stop')
    expect(stops).toHaveLength(2)
    const aria = stops.find((el) => el.textContent?.includes('Cafe Aria'))!
    // Order and Reserve open on this page (screens 4–5); Call is a phone link.
    const actions = within(within(aria).getByTestId('plan-stop-actions'))
    expect(actions.getAllByRole('button').map((b) => b.textContent)).toEqual(['Order', 'Reserve', 'Directions'])
    expect(actions.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Call', 'tel:0211234']])
    const rose = stops.find((el) => el.textContent?.includes('Rose Salon'))!
    expect(within(within(rose).getByTestId('plan-stop-actions')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Directions'])
  })

  it.each(['fa', 'ar'] as const)('renders in %s', async (locale) => {
    useDayPlanStore.getState().addPlace({ tenantId: 'aria', tenantName: 'Cafe Aria', branchId: 'aria-n' })
    const { PlanClientPage } = await import('@/app/plan/PlanClientPage')
    wrap(<PlanClientPage />, locale)
    const text = screen.getAllByTestId('plan-stop')[0]!.textContent ?? ''
    expect(text).not.toMatch(/actions\.|planner\./)
  })
})

describe('screen 2: add from a business page, route bar', () => {
  it('Add to my day route, then In today\'s route', async () => {
    const user = userEvent.setup()
    const { AddToRouteButton } = await import('@/components/plan/AddToRouteButton')
    wrap(<AddToRouteButton place={{ tenantId: 'napl', tenantName: 'Pizza Napoli', branchId: 'napl-1' }} />)
    await user.click(screen.getByRole('button', { name: 'Add to my day route' }))
    expect(screen.getByRole('button', { name: "In today's route" })).toBeDisabled()
    expect(useDayPlanStore.getState().tasks).toHaveLength(1)
  })

  it('the bar shows on public pages with a route, not on the route page or console', async () => {
    expect(routeBarHidden('/plan')).toBe(true)
    expect(routeBarHidden('/console/orders')).toBe(true)
    expect(routeBarHidden('/discover')).toBe(false)
    expect(routeBarHidden('/planet-cafe/one')).toBe(false)

    const { RouteBar } = await import('@/components/plan/RouteBar')
    pathname = '/discover'
    const { rerender } = wrap(<RouteBar />)
    expect(screen.queryByTestId('route-bar')).toBeNull()
    useDayPlanStore.getState().addPlace({ tenantId: 'aria', tenantName: 'Cafe Aria', branchId: 'aria-n' })
    rerender(<NextIntlClientProvider locale="en" messages={en}><RouteBar /></NextIntlClientProvider>)
    const tab = screen.getByTestId('route-bar')
    expect(tab.getAttribute('aria-label')).toBe("Today's route: 1 stop")
    expect(tab.textContent).toContain('1')
    expect(tab.getAttribute('aria-expanded')).toBe('false')

    // Keyboard click opens the drawer with the stops and the way to the route page.
    fireEvent.click(tab, { detail: 0 })
    expect(tab.getAttribute('aria-expanded')).toBe('true')
    const drawer = screen.getByRole('dialog', { name: "Today's route" })
    expect(drawer.textContent).toContain('Cafe Aria')
    expect(within(drawer).getByRole('link').getAttribute('href')).toBe('/plan')
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close' }))
    expect(tab.getAttribute('aria-expanded')).toBe('false')
  })

  it('the route tab stays while the cart has items', async () => {
    const { RouteBar } = await import('@/components/plan/RouteBar')
    const { useCartStore } = await import('@/stores')
    pathname = '/discover'
    useDayPlanStore.getState().addPlace({ tenantId: 'aria', tenantName: 'Cafe Aria', branchId: 'aria-n' })
    useCartStore.setState({ items: [{ id: 'x' } as never] })
    wrap(<RouteBar />)
    expect(screen.getByTestId('route-bar')).toBeTruthy()
    useCartStore.setState({ items: [] })
  })
})
