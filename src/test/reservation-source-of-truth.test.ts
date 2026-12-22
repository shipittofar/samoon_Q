/**
 * "Takes reservations" has one rule on the public site: the branch's own
 * reservation switch (Branch.reservations_enabled). The tenant feature flag
 * `reservations.enabled` (seeded from the business type), the business type
 * and the module registry no longer decide.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  anyBranchTakesReservations,
  branchTakesReservations,
  pickReservationBranch,
} from '@/lib/reservation-rule'
import {
  buildReservationPlaces,
  filterReservationPlaces,
  reservationHref,
  sortReservationPlacesByDistance,
  type ReservationPlace,
} from '@/lib/reservations'
import { buildFooterLinks, buildPublicCTAs, resolveReservationsEnabled } from '@/utils/public-context'
import { buildTenantNavigation } from '@/utils/navigation'
import { matchesFilters, type FilterState, type MarketplaceMeta, type PublicBranchInfo } from '@/types/marketplace'
import type { DiscoverItem } from '@/lib/discover-adapter'
import type { Tenant } from '@/types'

const branch = (over: Partial<PublicBranchInfo> = {}): PublicBranchInfo =>
  ({ id: 'b1', slug: 'main', name: 'Main', city: 'Tehran', address: 'Valiasr', ...over }) as PublicBranchInfo

const tenant = (over: Partial<Tenant> = {}): Tenant =>
  ({
    id: 't1',
    slug: 'cafe-a',
    name: 'Cafe A',
    is_active: true,
    status: 'active',
    created_at: '2026-01-01',
    businessTypes: ['cafe'],
    settings: {},
    ...over,
  }) as Tenant

describe('reservation rule', () => {
  it('only an explicit true switch counts', () => {
    expect(branchTakesReservations({ reservationsEnabled: true })).toBe(true)
    expect(branchTakesReservations({ reservationsEnabled: false })).toBe(false)
    expect(branchTakesReservations({})).toBe(false)
    expect(branchTakesReservations(null)).toBe(false)
    expect(anyBranchTakesReservations([{ reservationsEnabled: false }, { reservationsEnabled: true }])).toBe(true)
    expect(anyBranchTakesReservations([])).toBe(false)
  })

  it('picks the primary branch when it books, else another that does', () => {
    const a = { slug: 'a', reservationsEnabled: false }
    const b = { slug: 'b', reservationsEnabled: true }
    const c = { slug: 'c', reservationsEnabled: true }
    expect(pickReservationBranch([a, b, c], 'c')?.slug).toBe('c')
    expect(pickReservationBranch([a, b, c], 'a')?.slug).toBe('b')
    expect(pickReservationBranch([a], 'a')).toBeUndefined()
  })
})

describe('public CTAs, footer and header menu follow the branch switch', () => {
  it('tenant flag on but branch off → no Reserve CTA', () => {
    const ctas = buildPublicCTAs({
      tenantSlug: 't',
      branchSlug: 'b',
      featureFlags: { 'reservations.enabled': true },
      branch: { reservationsEnabled: false },
    })
    expect(ctas.reservation).toBeNull()
  })

  it('tenant flag off but branch on → Reserve CTA for that branch', () => {
    const ctas = buildPublicCTAs({
      tenantSlug: 't',
      branchSlug: 'b',
      featureFlags: { 'reservations.enabled': false },
      branch: { reservationsEnabled: true },
    })
    expect(ctas.reservation?.href).toBe('/t/b/reservation')
  })

  it('no branch known → no Reserve CTA, whatever the tenant flag says', () => {
    expect(resolveReservationsEnabled(undefined)).toBe(false)
    const ctas = buildPublicCTAs({ tenantSlug: 't', branchSlug: undefined, featureFlags: { 'reservations.enabled': true } })
    expect(ctas.reservation).toBeNull()
  })

  it('tenant homepage books at the branch that takes reservations', () => {
    const ctas = buildPublicCTAs({
      tenantSlug: 't',
      branchSlug: undefined,
      featureFlags: {},
      meta: { primaryBranchSlug: 'main', branchCount: 2 },
      branch: { reservationsEnabled: true },
      reservationBranchSlug: 'garden',
    })
    expect(ctas.reservation?.href).toBe('/t/garden/reservation')
  })

  it('footer: Reservations link only from the branch switch', () => {
    const off = buildFooterLinks({
      tenantSlug: 't',
      featureFlags: { 'reservations.enabled': true },
      meta: { primaryBranchSlug: 'main' },
      branch: { reservationsEnabled: false },
    })
    expect(off.some((l) => l.href.endsWith('/reservation'))).toBe(false)
    const on = buildFooterLinks({
      tenantSlug: 't',
      featureFlags: {},
      meta: { primaryBranchSlug: 'main' },
      branch: { reservationsEnabled: true },
      reservationBranchSlug: 'garden',
    })
    expect(on.find((l) => l.label === 'Reservations')?.href).toBe('/t/garden/reservation')
  })

  it('header menu: removes the business-type item when the branch is off, adds it when on', () => {
    const base = {
      tenant: tenant({ slug: 't', businessTypes: ['restaurant'] }),
      branchSlug: 'b',
      moduleNavItems: [
        { href: '/menu', label: 'Menu' },
        { href: '/reservation', label: 'Reservation' },
      ],
    }
    const off = buildTenantNavigation({ ...base, reservationHref: null })
    expect(off.some((l) => l.key === 'reservation')).toBe(false)

    const gym = buildTenantNavigation({
      ...base,
      tenant: tenant({ slug: 't', businessTypes: ['gym'] }),
      moduleNavItems: [{ href: '/menu', label: 'Menu' }],
      reservationHref: '/t/b/reservation',
    })
    expect(gym.find((l) => l.key === 'reservation')?.href).toBe('/t/b/reservation')
  })
})

describe('discover "Reservations" filter', () => {
  const filters = {
    categories: [],
    cities: [],
    priceLevels: [],
    openNow: false,
    amenities: [],
    services: ['reservations.enabled'],
  } as unknown as FilterState
  const meta = (branches: PublicBranchInfo[]) => ({ branches }) as unknown as MarketplaceMeta

  it('matches on a branch switch, not on the tenant flag', () => {
    expect(matchesFilters(meta([branch({ reservationsEnabled: true })]), {}, filters)).toBe(true)
    expect(
      matchesFilters(meta([branch({ reservationsEnabled: false })]), { 'reservations.enabled': true }, filters),
    ).toBe(false)
  })
})

describe('reservation picker data', () => {
  const items: DiscoverItem[] = [
    {
      tenant: tenant({ id: 't1', slug: 'cafe-a', name: 'Cafe Aria' }),
      meta: {} as DiscoverItem['meta'],
      branches: [
        branch({ id: 'a1', slug: 'north', name: 'North', reservationsEnabled: true, latitude: 35.8, longitude: 51.4 }),
        branch({ id: 'a2', slug: 'south', name: 'South', reservationsEnabled: false, latitude: 35.6, longitude: 51.4 }),
      ],
    },
    {
      tenant: tenant({ id: 't2', slug: 'grill-b', name: 'Grill Bistro', businessTypes: ['restaurant'] }),
      meta: {} as DiscoverItem['meta'],
      branches: [branch({ id: 'b1', slug: 'main', name: 'Main', city: 'Karaj' })],
    },
    {
      tenant: tenant({ id: 't3', slug: 'salon-c', name: 'Salon C', businessTypes: ['beauty_salon'] }),
      meta: {} as DiscoverItem['meta'],
      branches: [
        branch({ id: 'c1', slug: 'one', name: 'One', reservationsEnabled: true, latitude: 35.7, longitude: 51.4 }),
        branch({ id: 'c2', slug: 'two', name: 'Two', reservationsEnabled: true }),
      ],
    },
  ]

  it('lists only branches whose switch is on, whatever the business type', () => {
    const places = buildReservationPlaces(items)
    expect(places.map((p) => p.branchId)).toEqual(['a1', 'c1', 'c2'])
  })

  it('searches business, branch and city', () => {
    const places = buildReservationPlaces(items)
    expect(filterReservationPlaces(places, 'aria').map((p) => p.branchId)).toEqual(['a1'])
    expect(filterReservationPlaces(places, 'salon two').map((p) => p.branchId)).toEqual(['c2'])
    expect(filterReservationPlaces(places, 'grill')).toEqual([])
    expect(filterReservationPlaces(places, '  ')).toHaveLength(3)
  })

  it('sorts by distance and leaves out branches without a pin', () => {
    const places = buildReservationPlaces(items)
    const near = sortReservationPlacesByDistance(places, { lat: 35.71, lng: 51.4 })
    expect(near.map((p) => p.branchId)).toEqual(['c1', 'a1'])
    expect(near[0]!.distanceKm).toBeLessThan(near[1]!.distanceKm)
  })

  it('reads coordinates sent as decimal strings', () => {
    const [place] = buildReservationPlaces([
      {
        ...items[0]!,
        branches: [
          branch({ reservationsEnabled: true, latitude: '35.7' as unknown as number, longitude: '51.4' as unknown as number }),
        ],
      },
    ])
    expect(place!.point).toEqual({ lat: 35.7, lng: 51.4 })
  })

  it('links to the branch reservation page', () => {
    expect(reservationHref({ tenantSlug: 'cafe-a', branchSlug: 'north' } as ReservationPlace)).toBe('/cafe-a/north/reservation')
  })
})

describe('discoverService.getReservationDiscover (real API)', () => {
  const get = vi.fn()
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    vi.doMock('@/services/axios.instance', () => ({ default: { get } }))
    get.mockReset()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.doUnmock('@/services/axios.instance')
  })

  it('asks the backend for reservation businesses, reads every page and drops branches that are off', async () => {
    const row = (id: string, branches: { id: string; reservationsEnabled?: boolean }[]) => ({
      id,
      slug: id,
      name: id,
      is_active: true,
      branches: branches.map((b) => ({ ...b, slug: b.id, name: b.id, openNow: false, location: { address: '', city: '' } })),
    })
    get
      .mockResolvedValueOnce({ data: { count: 3, next: 'page2', previous: null, results: [row('a', [{ id: 'a1', reservationsEnabled: true }, { id: 'a2', reservationsEnabled: false }])] } })
      .mockResolvedValueOnce({ data: { count: 3, next: null, previous: 'page1', results: [row('b', [{ id: 'b1' }]), row('c', [{ id: 'c1', reservationsEnabled: true }])] } })

    const { discoverService } = await import('@/services/discover.service')
    const res = await discoverService.getReservationDiscover()

    expect(get).toHaveBeenCalledTimes(2)
    expect(get.mock.calls[0]![1]).toEqual({ params: { reservations: 'true', page: 1, page_size: 100 } })
    expect(get.mock.calls[1]![1]).toEqual({ params: { reservations: 'true', page: 2, page_size: 100 } })
    expect(res.results.map((t) => t.id)).toEqual(['a', 'c'])
    expect(res.results[0]!.branches!.map((b) => b.id)).toEqual(['a1'])
  })
})
