'use client'

import { useState, useMemo, useCallback, useEffect, useRef, type CSSProperties } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { WherePanel } from '@/components/location/WherePanel'
import { sameCity } from '@/data/cities'
import Link from 'next/link'
import { Clock, List, Loader2, Map as MapIcon, Route, SlidersHorizontal, Star, Store, Truck, X } from 'lucide-react'
import { DiscoverMap, type DiscoverRegion } from '@/components/location/DiscoverMap'
import { preloadMapView } from '@/components/maps'
import { useBusinessTypeName, useCategoryNames } from '@/hooks/useBusinessTypes'
import { groupCategories } from '@/services/business-types.service'
import { useAmenityName } from '@/hooks/useAmenities'
import { useUserLocation } from '@/hooks/location'
import { useNavigationStore } from '@/stores/navigation-store'
import { computeNearby, rankNearby, matchesMenuQuery, scopeResult, type BranchProximity, type NearbyResult } from '@/lib/nearby'
import { isInBounds, isInRegion, type GeoBounds } from '@/lib/geo'
import { readDiscoverControlSizes, readMapsSettings } from '@/lib/maps/config'
import type { GeoPoint } from '@/types/branch'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'
import { BusinessCard } from '@/components/marketplace/BusinessCard'
import { Button } from '@/components/ui/Button'
import { cn } from '@/utils'
import { useDiscover } from '@/hooks'
import {
  matchesSearch,
  matchesCategory,
  matchesFilters,
  sortItems,
  hasActiveFilters,
  countAdvancedFilters,
  DEFAULT_FILTERS,
  getMarketplaceMeta,
  collectBranchCategories,
  collectBranchAmenities,
  collectBranchCities,
} from '@/types/marketplace'
import type { FilterState, SortOption } from '@/types/marketplace'
import type { Tenant } from '@/types'
import type { MarketplaceMeta } from '@/types/marketplace'
import type { DiscoverItem } from '@/lib/discover-adapter'
import {
  WhereWhatBar,
  SearchOverlay,
  ScopeScroller,
  FilterSheet,
  FilterSection,
  FilterChip,
  ActiveFilterRow,
  ResultToolbar,
  EmptySearch,
  CollectionRail,
  CollectionRailCard,
  useRecentSearches,
  buildDiscoverSuggestions,
  PRICE_LEVEL_SYMBOLS,
} from '@/components/search'
import type { SuggestionItem } from '@/components/search'
import type { ActiveFilter } from '@/components/search'

export type TenantWithMeta = { tenant: Tenant; meta: MarketplaceMeta }
export type DiscoverRow = DiscoverItem

const SERVICE_OPTIONS = [
  { key: 'reservations.enabled', labelKey: 'reservations' },
  { key: 'loyalty.enabled', labelKey: 'loyaltyProgram' },
] as const

const SORT_OPTION_KEYS: { value: SortOption; labelKey: string }[] = [
  { value: 'recommended', labelKey: 'recommended' },
  { value: 'nearest', labelKey: 'nearest' },
  { value: 'highest_rated', labelKey: 'highestRated' },
  { value: 'most_reviewed', labelKey: 'mostReviewed' },
  { value: 'newest', labelKey: 'newest' },
  { value: 'alphabetical', labelKey: 'alphabetical' },
  { value: 'price_asc', labelKey: 'priceLowToHigh' },
  { value: 'open_now', labelKey: 'openNowFirst' },
]

/** Round buttons floating over the phone map; sizes come from CSS vars set from Platform Configuration. */
const MAP_FAB =
  'pointer-events-auto inline-flex h-[var(--dc-btn)] w-[var(--dc-btn)] shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] shadow-md transition-colors hover:bg-[var(--card-hover)]'
const MAP_FAB_ON = 'border-transparent bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent)]'

const SORT_VALUES = new Set<string>(SORT_OPTION_KEYS.map((o) => o.value))

export type DiscoverQueryState = {
  q: string
  category: string
  openNow: boolean
  sort: SortOption
  /** Phase L3 — list (default) or split list + map. */
  view: 'list' | 'map'
  /**
   * Only businesses with a branch whose service area covers the customer's
   * place. null = automatic: on as soon as a place is known (near=1 / near=0
   * are the customer's own choice).
   */
  near: boolean | null
}

export function parseDiscoverQuery(searchParams: { get: (key: string) => string | null }): DiscoverQueryState {
  const sort = searchParams.get('sort')
  return {
    q: searchParams.get('q') ?? '',
    category: searchParams.get('category') ?? '',
    openNow: searchParams.get('openNow') === '1',
    sort: sort && SORT_VALUES.has(sort) ? (sort as SortOption) : 'recommended',
    view: searchParams.get('view') === 'map' ? 'map' : 'list',
    near: searchParams.get('near') === '1' ? true : searchParams.get('near') === '0' ? false : null,
  }
}

export function serializeDiscoverQuery(state: DiscoverQueryState): string {
  const params = new URLSearchParams()
  if (state.q) params.set('q', state.q)
  if (state.category) params.set('category', state.category)
  if (state.openNow) params.set('openNow', '1')
  if (state.sort !== 'recommended') params.set('sort', state.sort)
  if (state.near !== null && state.near !== undefined) params.set('near', state.near ? '1' : '0')
  if (state.view === 'map') params.set('view', 'map')
  return params.toString()
}

function toggle<T>(arr: T[], val: T): T[] {
  return arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]
}

/**
 * Phase Z.6.2 — previously dropped any tenant whose `settings.marketplace`
 * was absent entirely. Every tenant is now kept.
 */
export function withMeta(tenants: Tenant[]): TenantWithMeta[] {
  return tenants.map((t) => ({ tenant: t, meta: getMarketplaceMeta(t.settings) ?? {} }))
}

type ProximityProps = {
  nearby?: Map<string, NearbyResult<DiscoverItem>>
  highlightedId?: string | null
  onHover?: (tenantId: string | null) => void
}

function BusinessGrid({
  items,
  highlightQuery,
  compact,
  nearby,
  highlightedId,
  onHover,
}: {
  items: DiscoverItem[]
  highlightQuery?: string
  /** Split (map) view: fewer columns. */
  compact?: boolean
} & ProximityProps) {
  return (
    <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-5' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'}>
      {items.map(({ tenant, meta, branches }) => (
        <BusinessCard
          key={tenant.id}
          tenant={tenant}
          meta={meta}
          branches={branches}
          highlightQuery={highlightQuery}
          proximity={nearby?.get(tenant.id)?.best}
          highlighted={highlightedId === tenant.id}
          onHoverChange={onHover ? (h) => onHover(h ? tenant.id : null) : undefined}
        />
      ))}
    </div>
  )
}

/** Rail "Near you": serving or close businesses, within this distance. */
const NEAR_YOU_MAX_KM = 15
/** A chosen city covers its border and this much around it ("Ramsar and around"). */
const REGION_MARGIN_KM = 3

function LoadingSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="h-72 rounded-[1.125rem] bg-[var(--card)] border border-[var(--border)]/50 animate-pulse"
          aria-hidden="true"
        />
      ))}
    </div>
  )
}

export function DiscoverClientPage() {
  const t = useTranslations('discover')
  const tMarket = useTranslations('marketplace')
  const tSearch = useTranslations('searchUi')
  const tNear = useTranslations('nearby')
  const tWhere = useTranslations('where')
  const locale = useLocale()
  const { data: discoverItems = [], isLoading, isError } = useDiscover()
  const router = useRouter()
  const searchParams = useSearchParams()
  const url = useMemo(() => parseDiscoverQuery(searchParams), [searchParams])
  const searchQuery = url.q
  const selectedCategory = url.category
  const sortBy = url.sort

  const [overlayOpen, setOverlayOpen] = useState(false)
  const [draftQuery, setDraftQuery] = useState(() => url.q)
  const [showFilters, setShowFilters] = useState(false)
  const [advancedFilters, setFilters] = useState<FilterState>(DEFAULT_FILTERS)
  const filters: FilterState = useMemo(
    () => ({ ...advancedFilters, openNow: url.openNow }),
    [advancedFilters, url.openNow],
  )
  const recents = useRecentSearches('discover')

  // Phase L3 — where to measure from: a map area the customer chose, else their location.
  // The one live-location watcher of the page (the "Where" panel uses it too).
  const loc = useUserLocation({ watch: true })
  const { location } = loc
  const [whereOpen, setWhereOpen] = useState(false)
  const { maxServiceRadiusKm: maxRadiusKm, nearbyRadiusKm } = useMemo(() => readMapsSettings(), [])
  // Phase L4 — a travel mode the customer picked in Directions changes card ETAs too.
  const travelPref = useNavigationStore((s) => s.travelMode)
  const travelMode = travelPref === 'auto' ? undefined : travelPref
  // "Search this area": the visible map area the customer chose.
  const [area, setArea] = useState<{ center: GeoPoint; bounds: GeoBounds } | null>(null)
  const areaCenter = area?.center ?? null
  // A city picked from the list: its border is where to look. Its centre is
  // not where the customer is, so it is no distance origin.
  const chosenRegion = useMemo<DiscoverRegion | null>(
    () =>
      location.source === 'manual' && location.border && location.border.length >= 3
        ? { name: location.city ?? '', points: location.border }
        : null,
    [location.source, location.border, location.city],
  )
  // "Remove boundary": the visible map area takes over from the city.
  const [regionCleared, setRegionCleared] = useState(false)
  // The platform default centre (and a picked city's centre) is a guess — don't print distances from it.
  const deviceKnown = location.source !== 'default' && !chosenRegion
  // A place the customer picked (map pin or saved address) is where they want
  // to look: results stay inside it, with no quiet "showing all areas" fallback.
  const locationChosen = location.source === 'manual' || location.source === 'address'
  const [showEverywhere, setShowEverywhere] = useState(false)
  useEffect(() => {
    setShowEverywhere(false)
    setRegionCleared(false)
    setArea(null)
    // Timestamp too: choosing the same city again brings its boundary back.
  }, [location.point.lat, location.point.lng, location.timestamp])
  const activeRegion = chosenRegion && !regionCleared && !showEverywhere ? chosenRegion : null
  // Distances are always from the customer; a chosen map area only decides
  // *which* businesses are listed (and is the reference when we don't know them).
  // Any place the customer gave (device, map pin, address, city).
  const placeKnown = location.source !== 'default'
  // "Serves me" and distances are measured from that place, never from the map's middle.
  const origin = placeKnown ? location.point : (areaCenter ?? location.point)
  // Distances only from where the customer really is (device, map pin, address):
  // never from a city's centre or the middle of the map.
  const located = deviceKnown
  const isMap = url.view === 'map'
  // Once opened, the map stays mounted (hidden) so closing and reopening it is instant.
  const [mapMounted, setMapMounted] = useState(isMap)
  useEffect(() => {
    if (isMap) setMapMounted(true)
  }, [isMap])
  // Fetch the map code while the browser is idle, before anyone taps "Map".
  useEffect(() => {
    if (typeof window === 'undefined') return
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void }
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(preloadMapView)
      return () => w.cancelIdleCallback?.(id)
    }
    const id = window.setTimeout(preloadMapView, 1500)
    return () => window.clearTimeout(id)
  }, [])
  // Desktop split view: the map sits right under the sticky search bar, whatever its height.
  const barRef = useRef<HTMLDivElement>(null)
  const [barHeight, setBarHeight] = useState(0)
  useEffect(() => {
    const el = barRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setBarHeight(el.offsetHeight))
    ro.observe(el)
    setBarHeight(el.offsetHeight)
    return () => ro.disconnect()
  }, [])
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const ignoreFocusRef = useRef(false)
  // Phone map view: sizes of the controls floating over the map (superuser setting).
  const controlSizes = useMemo(() => readDiscoverControlSizes(), [])

  useEffect(() => {
    if (!overlayOpen) setDraftQuery(searchQuery)
  }, [searchQuery, overlayOpen])

  const replaceDiscoverQuery = useCallback(
    (patch: Partial<DiscoverQueryState>) => {
      const qs = serializeDiscoverQuery({ ...url, ...patch })
      if (qs === serializeDiscoverQuery(url)) return
      // Only the query string changes: update the address bar in place. A
      // router navigation would refetch the page from the server first, which
      // is what made opening and closing the map slow. The state must be null:
      // Next.js ignores a state that carries its own marker (__NA) and then
      // never updates useSearchParams, so the map would not open.
      window.history.replaceState(null, '', qs ? `/discover?${qs}` : '/discover')
    },
    [url],
  )

  // A newly chosen place turns "serves me" back on (automatic), even if the
  // customer had turned it off for the previous place. Device updates don't.
  const placeKey = location.source === 'gps' ? 'gps' : `${location.source}:${location.point.lat}:${location.point.lng}:${location.timestamp}`
  const lastPlaceKeyRef = useRef(placeKey)
  useEffect(() => {
    if (lastPlaceKeyRef.current === placeKey) return
    lastPlaceKeyRef.current = placeKey
    if (url.near === false) replaceDiscoverQuery({ near: null })
  }, [placeKey, url.near, replaceDiscoverQuery])

  const setSelectedCategory = useCallback(
    (category: string) => {
      replaceDiscoverQuery({ category })
      // Another business type has its own categories.
      setFilters((f) => (f.categories.length ? { ...f, categories: [] } : f))
    },
    [replaceDiscoverQuery],
  )

  const setSortBy = useCallback(
    (sort: SortOption) => replaceDiscoverQuery({ sort }),
    [replaceDiscoverQuery],
  )

  const commitSearch = useCallback(
    (q: string) => {
      const next = q.trim()
      ignoreFocusRef.current = true
      setDraftQuery(next)
      setOverlayOpen(false)
      replaceDiscoverQuery({ q: next })
      if (next) recents.add(next)
    },
    [recents.add, replaceDiscoverQuery],
  )

  const handleSuggestion = useCallback(
    (item: SuggestionItem) => {
      if (item.href) {
        recents.add(item.label)
        router.push(item.href)
        return
      }
      commitSearch(item.query ?? item.label)
    },
    [commitSearch, recents.add, router],
  )

  const allWithMeta = useMemo(() => discoverItems, [discoverItems])

  const availableCategories = useMemo(() => {
    const seen = new Set<string>()
    allWithMeta.forEach(({ tenant }) => tenant.businessTypes.forEach((bt) => seen.add(bt)))
    return Array.from(seen)
  }, [allWithMeta])

  // The categories on offer, of the chosen business type when there is one.
  const categoryNames = useCategoryNames()
  const allBusinessCategories = useMemo(
    () => categoryNames(collectBranchCategories(allWithMeta.flatMap(({ branches, meta }) => branches ?? meta.branches ?? []))),
    [allWithMeta, categoryNames],
  )
  const categoryGroups = useMemo(
    () =>
      groupCategories(
        allBusinessCategories
          .filter((c) => !selectedCategory || c.businessType === selectedCategory)
          .sort((a, b) => a.name.localeCompare(b.name)),
      ),
    [allBusinessCategories, selectedCategory],
  )

  const availableCities = useMemo(() => {
    const seen = new Set<string>()
    allWithMeta.forEach(({ branches, meta }) => collectBranchCities(branches ?? meta.branches, meta.city).forEach((c) => seen.add(c)))
    return Array.from(seen).sort()
  }, [allWithMeta])

  const amenityName = useAmenityName()
  const typeName = useBusinessTypeName()
  const availableAmenities = useMemo(() => {
    const seen = new Set<string>()
    allWithMeta.forEach(({ branches, meta }) => {
      collectBranchAmenities(branches ?? meta.branches).forEach((a) => seen.add(a))
    })
    return Array.from(seen).sort()
  }, [allWithMeta])

  const nearbyResults = useMemo(
    () => computeNearby(allWithMeta, origin, { maxRadiusKm, itemQuery: searchQuery, travelMode }),
    [allWithMeta, origin, maxRadiusKm, searchQuery, travelMode],
  )
  const nearbyById = useMemo(
    () => new Map(nearbyResults.map((r) => [r.item.tenant.id, r])),
    [nearbyResults],
  )

  const isSearchMode = !!searchQuery
  // Item search ("pizza") or a chosen map area ranks by distance unless the customer picked a sort.
  const rankByDistance = located && (sortBy === 'nearest' || (sortBy === 'recommended' && (isSearchMode || areaCenter !== null)))

  // Everything geographic is decided per BRANCH (a business has no location):
  //   where — inside the chosen map area, else within the nearby radius or
  //           serving the customer;
  //   serves me — the branch's service area covers the customer.
  // A business is listed when at least one branch passes; its card, distance
  // and map pins then use only those branches.
  const whereScope = useMemo<((b: BranchProximity) => boolean) | null>(() => {
    if (activeRegion) return (b) => isInRegion(b.point, activeRegion.points, REGION_MARGIN_KM)
    if (area) return (b) => isInBounds(b.point, area.bounds)
    if (deviceKnown && !showEverywhere) return (b) => b.inside || b.distanceKm <= nearbyRadiusKm
    return null
  }, [activeRegion, area, deviceKnown, nearbyRadiusKm, showEverywhere])
  // On by itself once a place is known; the chip turns it off (near=0).
  const servesMe = placeKnown && (url.near ?? true)

  const filteredState = useMemo(() => {
    let result = allWithMeta
    if (selectedCategory) {
      result = result.filter(({ tenant }) => matchesCategory(tenant.businessTypes, selectedCategory))
    }
    if (searchQuery) {
      result = result.filter(({ tenant, meta, branches }) =>
        matchesSearch(tenant.name, meta, tenant.businessTypes, searchQuery) ||
        matchesMenuQuery(branches, searchQuery),
      )
    }
    if (hasActiveFilters(filters)) {
      result = result.filter(({ tenant, meta }) => {
        const flags = tenant.settings?.featureFlags ?? {}
        return matchesFilters(meta, flags, filters)
      })
    }
    // Per-branch scope. "Where" falls back to every area when nothing is
    // around the customer (and says so); "serves me" never falls back.
    const preferMenu = !!searchQuery
    const scopeWith = (where: ((b: BranchProximity) => boolean) | null) => {
      const keep = (b: BranchProximity) => (!where || where(b)) && (!servesMe || b.inside)
      const map = new Map<string, NearbyResult<DiscoverItem>>()
      for (const item of result) {
        const r = nearbyById.get(item.tenant.id)
        const s = r ? scopeResult(r, keep, preferMenu) : null
        if (s) map.set(item.tenant.id, s)
      }
      return map
    }
    let nearbyEmpty = false
    let scoped: Map<string, NearbyResult<DiscoverItem>> | null = null
    if (whereScope || servesMe) {
      scoped = scopeWith(whereScope)
      if (scoped.size === 0 && whereScope && !area && !activeRegion && result.length > 0) {
        nearbyEmpty = true
        // A chosen place keeps the list empty (the notice offers "show all
        // areas"); a device fix we only guessed falls back to every area.
        if (!locationChosen) scoped = servesMe ? scopeWith(null) : null
      }
      if (scoped?.size === 0 && activeRegion && result.length > 0) nearbyEmpty = true
      if (scoped) {
        const keepIds = scoped
        result = result.filter((i) => keepIds.has(i.tenant.id))
      }
    }
    const scopedOf = (id: string) => scoped?.get(id) ?? nearbyById.get(id)
    const sorted = rankByDistance
      ? rankNearby(result.map((i) => scopedOf(i.tenant.id)).filter((r): r is NearbyResult<DiscoverItem> => !!r)).map((r) => r.item)
      : sortItems(result, sortBy === 'nearest' ? 'recommended' : sortBy)
    return { items: sorted, nearbyEmpty, scoped }
  }, [allWithMeta, searchQuery, selectedCategory, filters, sortBy, nearbyById, rankByDistance, whereScope, servesMe, area, activeRegion, locationChosen])
  const filtered = filteredState.items
  const nearbyEmpty = filteredState.nearbyEmpty
  // Only when we quietly widened a guessed (device) radius. A place the
  // customer chose, or the map area, is self-explanatory: no "within N km" line.
  const showNearbyNotice = nearbyEmpty && !locationChosen && !activeRegion && !area

  // Cards and pins use the in-scope branches only (a chain's branches
  // elsewhere, or ones that don't serve the customer, never show).
  const scopedById = useMemo(() => {
    const m = new Map<string, NearbyResult<DiscoverItem>>()
    for (const i of filtered) {
      const r = filteredState.scoped?.get(i.tenant.id) ?? nearbyById.get(i.tenant.id)
      if (r) m.set(i.tenant.id, r)
    }
    return m
  }, [filtered, filteredState.scoped, nearbyById])
  const cardNearby = located ? scopedById : undefined
  const mapResults = useMemo(() => [...scopedById.values()], [scopedById])
  const nearYou = useMemo(
    () =>
      located && !areaCenter
        ? rankNearby(nearbyResults)
            .filter((r) => r.best && (r.best.inside || r.best.distanceKm <= NEAR_YOU_MAX_KM))
            .map((r) => r.item)
        : [],
    [located, areaCenter, nearbyResults],
  )
  const selectedOnMap = highlightedId ? filtered.find((i) => i.tenant.id === highlightedId) : undefined

  const selectFromMap = useCallback((tenantId: string) => {
    setHighlightedId(tenantId)
    if (typeof document !== 'undefined') {
      document
        .querySelector(`[data-discover-list] [data-tenant-id="${CSS.escape(tenantId)}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [])
  const filterCount = countAdvancedFilters(filters)
  // Phone map view: the business type moves into the filters sheet, so it counts there.
  const mapFilterCount = filterCount + (isMap && selectedCategory ? 1 : 0)
  // Once a place is chosen (city, map pin, address or the map area) the page is
  // just "what is there": no Popular / New / Featured rails.
  const showRails = !selectedCategory && !isMap && !activeRegion && !area && !locationChosen

  // Rails show what is in the chosen place too (never a business in another city).
  const railBase = allWithMeta
  const featured = useMemo(() => railBase.filter(({ meta }) => meta.featured), [railBase])
  const popular = useMemo(() => railBase.filter(({ meta }) => meta.popular && !meta.featured), [railBase])
  const newest = useMemo(() => railBase.filter(({ meta }) => meta.isNew), [railBase])
  const topRated = useMemo(
    () => sortItems([...railBase], 'highest_rated').filter(({ meta }) => (meta.rating ?? 0) >= 4.5),
    [railBase],
  )

  const rails = useMemo(() => {
    const candidates = [
      ...(nearYou.length > 0 ? [{ key: 'near', title: tNear('nearYouRail'), items: nearYou }] : []),
      { key: 'featured', title: t('sectionFeatured'), items: featured },
      { key: 'popular', title: t('sectionPopular'), items: popular },
      { key: 'new', title: t('sectionNewlyOpened'), items: newest },
    ].filter((rail) => rail.items.length > 0)
    if (candidates.length < 2 && topRated.length > 0) {
      candidates.push({ key: 'rated', title: t('sectionTopRated'), items: topRated })
    }
    return candidates.slice(0, nearYou.length > 0 ? 4 : 3)
  }, [featured, popular, newest, topRated, t, tNear, nearYou])

  const suggestionGroups = useMemo(
    () => buildDiscoverSuggestions(draftQuery, allWithMeta),
    [draftQuery, allWithMeta],
  )

  const scopeItems = useMemo(
    () => [
      { id: '', label: tMarket('all') },
      ...availableCategories.map((cat) => ({
        id: cat,
        label: typeName(cat),
      })),
    ],
    [availableCategories, tMarket, typeName],
  )

  const shortcutItems = scopeItems.filter((s) => s.id).slice(0, 3)

  const activeFilterChips: ActiveFilter[] = useMemo(() => {
    const chips: ActiveFilter[] = []
    filters.priceLevels.forEach((p) =>
      chips.push({ id: `price-${p}`, label: PRICE_LEVEL_SYMBOLS[p] ?? String(p) }),
    )
    allBusinessCategories
      .filter((c) => filters.categories.includes(c.id))
      .forEach((c) => chips.push({ id: `category-${c.id}`, label: c.name }))
    filters.cities.forEach((c) => chips.push({ id: `city-${c}`, label: c }))
    filters.services.forEach((s) => {
      const opt = SERVICE_OPTIONS.find((o) => o.key === s)
      chips.push({ id: `service-${s}`, label: opt ? tMarket(opt.labelKey) : s })
    })
    filters.amenities.forEach((a) => chips.push({ id: `amenity-${a}`, label: amenityName(a) }))
    return chips
  }, [filters, tMarket, amenityName, allBusinessCategories])

  function removeActiveFilter(id: string) {
    if (id.startsWith('price-')) {
      const n = Number(id.slice(6))
      setFilters((f) => ({ ...f, priceLevels: f.priceLevels.filter((p) => p !== n) }))
      return
    }
    if (id.startsWith('category-')) {
      const v = Number(id.slice(9))
      setFilters((f) => ({ ...f, categories: f.categories.filter((c) => c !== v) }))
      return
    }
    if (id.startsWith('city-')) {
      const v = id.slice(5)
      setFilters((f) => ({ ...f, cities: f.cities.filter((c) => c !== v) }))
      return
    }
    if (id.startsWith('service-')) {
      const v = id.slice(8)
      setFilters((f) => ({ ...f, services: f.services.filter((s) => s !== v) }))
      return
    }
    if (id.startsWith('amenity-')) {
      const v = id.slice(8)
      setFilters((f) => ({ ...f, amenities: f.amenities.filter((a) => a !== v) }))
    }
  }

  function clearAll() {
    setDraftQuery('')
    setFilters(DEFAULT_FILTERS)
    setArea(null)
    setShowEverywhere(false)
    setRegionCleared(false)
    replaceDiscoverQuery({ q: '', category: '', openNow: false, sort: 'recommended', near: null })
  }

  function resetAdvancedFilters() {
    setFilters((f) => ({ ...DEFAULT_FILTERS, openNow: f.openNow }))
  }

  const resultLabel = searchQuery
    ? t('resultsCountForQuery', { count: filtered.length, query: searchQuery })
    : t('resultsCount', { count: filtered.length })

  // "Where" token: what decides the results right now.
  // What the list shows right now: the map area wins once the map decides it.
  const whereText = activeRegion
    ? activeRegion.name || tWhere('pickedCity')
    : area
      ? tWhere('mapArea')
      : showEverywhere
        ? tWhere('everywhere')
        : location.source === 'gps'
          ? location.city || tWhere('nearYou')
          : location.source === 'manual'
            ? location.city || tWhere('pickedPoint')
            : location.source === 'address'
              ? location.city || tWhere('savedAddress')
              : tWhere('choose')
  const whereMuted = location.source === 'default' && !area && !showEverywhere

  // A city with no border from the map server: centre of its businesses.
  const cityCenter = useCallback(
    (name: string): GeoPoint | null => {
      const pts: GeoPoint[] = []
      for (const r of nearbyResults) {
        for (const b of r.branches) if (sameCity(b.city, name)) pts.push(b.point)
      }
      if (!pts.length) return null
      return { lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length, lng: pts.reduce((a, p) => a + p.lng, 0) / pts.length }
    },
    [nearbyResults],
  )

  const ratingFmt = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }), [locale])
  const pillOf = useCallback(
    (item: DiscoverItem) => ({
      title: item.tenant.name,
      sub: item.meta.rating ? `★ ${ratingFmt.format(item.meta.rating)}` : tNear('noReviewsYet'),
    }),
    [ratingFmt, tNear],
  )

  const listHeading = activeRegion
    ? tWhere('inRegion', { city: activeRegion.name })
    : area
      ? tWhere('inMapArea')
      : t('allBusinesses')

  const sortOptions = SORT_OPTION_KEYS.map(({ value, labelKey }) => ({
    value,
    label: tMarket(`sortOptions.${labelKey}`),
  }))

  return (
    <>
      <Header />

      <main id="main-content">
        <h1 className="sr-only">{t('headingPrefix')} {t('headingAccent')}</h1>

        {/* One compact bar on the page's own surface (no separate strip):
            where + what, then the filters row. Only this stays pinned. */}
        <div ref={barRef} className={`sticky top-16 z-30 bg-[var(--bg)]${isMap ? ' hidden lg:block' : ''}`}>
          <div className={cn('mx-auto px-4 pt-2 pb-3 space-y-2.5', isMap ? 'max-w-[1600px]' : 'max-w-7xl')}>
            <div className="flex items-center gap-2">
              <WhereWhatBar
                className="min-w-0 flex-1 lg:max-w-2xl"
                where={whereText}
                whereMuted={whereMuted}
                onWhere={() => setWhereOpen(true)}
                query={searchQuery}
                placeholder={t('searchPlaceholder')}
                onWhat={() => {
                  setDraftQuery(searchQuery)
                  setOverlayOpen(true)
                }}
                onClear={() => {
                  setDraftQuery('')
                  replaceDiscoverQuery({ q: '' })
                }}
                searchLabel={tMarket('searchBusinesses')}
                whereLabel={tWhere('title')}
                clearLabel={tSearch('clear')}
              />
              {/* Phase L5 — multi-stop day planner */}
              <Link
                href="/plan"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-subtle)]"
                data-testid="plan-my-day-link"
                aria-label={tNear('planMyDay')}
              >
                <Route className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{tNear('planMyDay')}</span>
              </Link>
              <button
                type="button"
                onClick={() => replaceDiscoverQuery({ view: isMap ? 'list' : 'map' })}
                aria-pressed={isMap}
                className="hidden lg:inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--fg)] px-3 text-[13px] font-semibold text-[var(--bg)] hover:opacity-90"
              >
                {isMap ? <List className="h-4 w-4" aria-hidden="true" /> : <MapIcon className="h-4 w-4" aria-hidden="true" />}
                {isMap ? tNear('hideMap') : tNear('showMap')}
              </button>
            </div>
            {showNearbyNotice && (
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--warning-text)]" role="status" data-testid="nearby-empty">
                <span>{tNear('nothingWithin', { km: nearbyRadiusKm })}</span>
              </p>
            )}

            {!isLoading && (
              <ScopeScroller
                items={scopeItems}
                selected={selectedCategory}
                onChange={setSelectedCategory}
                ariaLabel={tMarket('filterByBusinessTypeAria')}
                leading={
                  <>
                    <FilterChip
                      className="shrink-0 snap-start"
                      selected={filterCount > 0}
                      onClick={() => setShowFilters(true)}
                      count={filterCount > 0 ? filterCount : undefined}
                      icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                    >
                      {tSearch('filters')}
                    </FilterChip>
                    <FilterChip
                      className="shrink-0 snap-start"
                      selected={filters.openNow}
                      onClick={() => replaceDiscoverQuery({ openNow: !filters.openNow })}
                      icon={<Clock className="h-3.5 w-3.5" />}
                    >
                      {tMarket('openNow')}
                    </FilterChip>
                    {placeKnown && (
                      <FilterChip
                        data-testid="serves-me-chip"
                        className="shrink-0 snap-start"
                        selected={servesMe}
                        onClick={() => replaceDiscoverQuery({ near: !servesMe })}
                        title={tNear('servesMe')}
                        icon={<Truck className="h-3.5 w-3.5" />}
                      >
                        {tNear('servesMeShort')}
                      </FilterChip>
                    )}
                    <FilterChip
                      className="shrink-0 snap-start"
                      selected={url.sort === 'highest_rated'}
                      onClick={() => setSortBy(url.sort === 'highest_rated' ? 'recommended' : 'highest_rated')}
                      icon={<Star className="h-3.5 w-3.5" />}
                    >
                      {tWhere('topRated')}
                    </FilterChip>
                    <span className="mx-0.5 w-px shrink-0 self-stretch bg-[var(--border)]" aria-hidden="true" />
                  </>
                }
              />
            )}
          </div>
        </div>

        <div
          // Desktop map view: one screen. The map stays put; only the list scrolls (inside its column).
          className={isMap ? 'max-w-[1600px] mx-auto lg:px-4 lg:pb-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6 lg:h-[calc(100dvh_-_4rem_-_var(--bar-h))]' : 'max-w-7xl mx-auto px-4 py-6'}
          style={{ '--bar-h': `${barHeight}px` } as CSSProperties}
        >
          {mapMounted && !isLoading && !isError && (
            <aside
              className={cn(
                // Phones: pinned under the header, so the page can't scroll it away.
                'isolate max-lg:fixed max-lg:inset-x-0 max-lg:top-16 max-lg:bottom-0 max-lg:z-20 lg:relative lg:order-none lg:col-start-2 lg:row-start-1 max-lg:[&_.leaflet-control-zoom]:hidden',
                !isMap && 'hidden',
              )}
              style={{
                '--dc-btn': `${controlSizes.buttonSize}px`,
                '--dc-icon': `${controlSizes.iconSize}px`,
                '--dc-search': `${controlSizes.searchHeight}px`,
              } as CSSProperties}
              aria-hidden={!isMap || undefined}
            >
              <div className="h-full lg:min-h-[320px]">
                <DiscoverMap
                  results={mapResults}
                  user={deviceKnown ? location.point : null}
                  highlightedTenantId={highlightedId}
                  focusTenantId={isMap ? highlightedId : null}
                  onSelectTenant={selectFromMap}
                  region={activeRegion}
                  onClearRegion={(a) => {
                    setRegionCleared(true)
                    setArea(a)
                    setHighlightedId(null)
                  }}
                  onAreaChange={(a) => {
                    setArea(a)
                  }}
                  pillOf={pillOf}
                  autoFit={isMap && !area}
                  className="h-full"
                  mapClassName="max-lg:rounded-none max-lg:border-0"
                  regionButtonClassName="max-lg:top-[calc(var(--dc-search)+1.5rem)]"
                />
              </div>

              {/* Phone map view: search and tools float over the map (pinch to zoom). */}
              <div className="pointer-events-none absolute inset-x-3 top-3 z-[1100] flex flex-col gap-2 lg:hidden" data-testid="discover-map-controls">
                <div className="flex items-center gap-2">
                  <WhereWhatBar
                    className="pointer-events-auto !h-[var(--dc-search)] min-w-0 flex-1 shadow-md"
                    where={whereText}
                    whereMuted={whereMuted}
                    onWhere={() => setWhereOpen(true)}
                    query={searchQuery}
                    placeholder={t('searchPlaceholder')}
                    onWhat={() => {
                      setDraftQuery(searchQuery)
                      setOverlayOpen(true)
                    }}
                    onClear={() => {
                      setDraftQuery('')
                      replaceDiscoverQuery({ q: '' })
                    }}
                    searchLabel={tMarket('searchBusinesses')}
                    whereLabel={tWhere('title')}
                    clearLabel={tSearch('clear')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowFilters(true)}
                    className={cn(MAP_FAB, 'relative', mapFilterCount > 0 && MAP_FAB_ON)}
                    aria-label={mapFilterCount > 0 ? `${tSearch('filters')} (${mapFilterCount})` : tSearch('filters')}
                    data-testid="map-filters-button"
                  >
                    <SlidersHorizontal className="h-[var(--dc-icon)] w-[var(--dc-icon)]" aria-hidden="true" />
                    {mapFilterCount > 0 && (
                      <span className="absolute -top-1 -end-1 min-w-[18px] rounded-full bg-[var(--fg)] px-1 text-center text-[11px] font-semibold leading-[18px] text-[var(--bg)]">
                        {mapFilterCount}
                      </span>
                    )}
                  </button>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col items-start gap-2">
                    {showNearbyNotice && (
                      <p className="pointer-events-auto mt-12 flex flex-wrap items-center gap-x-2 rounded-2xl bg-[var(--card)] px-3 py-1.5 text-xs text-[var(--warning-text)] shadow-md" role="status">
                        <span>{tNear('nothingWithin', { km: nearbyRadiusKm })}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => replaceDiscoverQuery({ openNow: !filters.openNow })}
                      aria-pressed={filters.openNow}
                      aria-label={tMarket('openNow')}
                      title={tMarket('openNow')}
                      className={cn(MAP_FAB, filters.openNow && MAP_FAB_ON)}
                    >
                      <Clock className="h-[var(--dc-icon)] w-[var(--dc-icon)]" aria-hidden="true" />
                    </button>
                    {placeKnown && (
                      <button
                        type="button"
                        onClick={() => replaceDiscoverQuery({ near: !servesMe })}
                        aria-pressed={servesMe}
                        aria-label={tNear('servesMe')}
                        title={tNear('servesMe')}
                        className={cn(MAP_FAB, servesMe && MAP_FAB_ON)}
                      >
                        <Truck className="h-[var(--dc-icon)] w-[var(--dc-icon)]" aria-hidden="true" />
                      </button>
                    )}
                    <Link href="/plan" aria-label={tNear('planMyDay')} title={tNear('planMyDay')} className={MAP_FAB}>
                      <Route className="h-[var(--dc-icon)] w-[var(--dc-icon)]" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>

              {selectedOnMap && (
                <div className="absolute inset-x-3 bottom-20 z-[1100] max-h-[55%] overflow-y-auto rounded-2xl shadow-xl lg:hidden" data-testid="map-selected-card">
                  <button
                    type="button"
                    onClick={() => setHighlightedId(null)}
                    className="absolute top-2 start-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--card)]/90 text-[var(--fg)] shadow"
                    aria-label={tNear('closePlaceCard')}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <BusinessCard
                    tenant={selectedOnMap.tenant}
                    meta={selectedOnMap.meta}
                    branches={selectedOnMap.branches}
                    proximity={cardNearby?.get(selectedOnMap.tenant.id)?.best}
                  />
                </div>
              )}
            </aside>
          )}
          <div className={isMap ? 'hidden lg:block lg:col-start-1 lg:row-start-1 min-w-0 lg:h-full lg:overflow-y-auto lg:overscroll-contain scrollbar-hide lg:px-1.5 lg:pt-1.5 lg:pb-6' : undefined} data-discover-list>
          {isError && (
            <div className="py-20 text-center" role="alert">
              <Store className="w-12 h-12 text-[var(--fg-muted)] mx-auto mb-4" aria-hidden="true" />
              <p className="text-[var(--fg-muted)]">{t('errorLoad')}</p>
            </div>
          )}

          {isLoading && (
            <div aria-live="polite" aria-busy="true">
              <span className="sr-only">{t('loadingBusinesses')}</span>
              <div className="flex items-center gap-2 text-[var(--fg-muted)] mb-6">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              </div>
              <LoadingSkeleton />
            </div>
          )}

          {!isLoading && !isError && (
            <div>
              {isSearchMode ? (
                <>
                  <div className="mb-4 space-y-3">
                    <ResultToolbar
                      resultLabel={resultLabel}
                      sortValue={sortBy}
                      sortOptions={sortOptions}
                      onSortChange={(v) => setSortBy(v as SortOption)}
                      sortAriaLabel={tMarket('sortResults')}
                    />
                    <ActiveFilterRow
                      filters={activeFilterChips}
                      onRemove={removeActiveFilter}
                      ariaLabel={tSearch('activeFilters')}
                      removeLabel={(label) => tSearch('removeFilter', { label })}
                    />
                  </div>

                  {filtered.length > 0 ? (
                    <section aria-label={t('searchResultsAria')}>
                      <BusinessGrid
                        items={filtered}
                        highlightQuery={searchQuery}
                        compact={isMap}
                        nearby={cardNearby}
                        highlightedId={highlightedId}
                        onHover={isMap ? setHighlightedId : undefined}
                      />
                    </section>
                  ) : (
                    <EmptySearch
                      title={t('noBusinessesFound')}
                      description={
                        selectedCategory
                          ? t('noMatchCategoryQuery', { category: selectedCategory, query: searchQuery })
                          : t('noMatchQuery', { query: searchQuery })
                      }
                      action={
                        <Button onClick={clearAll}>{t('clearAllFilters')}</Button>
                      }
                    >
                      <div className="flex flex-wrap justify-center gap-2 -mt-4 mb-8">
                        {shortcutItems.map((s) => (
                          <FilterChip
                            key={s.id}
                            onClick={() => {
                              setFilters(DEFAULT_FILTERS)
                              setDraftQuery('')
                              replaceDiscoverQuery({ q: '', category: s.id, openNow: false })
                            }}
                          >
                            {s.label}
                          </FilterChip>
                        ))}
                      </div>
                    </EmptySearch>
                  )}
                </>
              ) : (
                <>
                  {showRails && rails.map((rail) => (
                    <CollectionRail key={rail.key} title={rail.title}>
                      {rail.items.slice(0, 8).map(({ tenant, meta, branches }) => (
                        <CollectionRailCard key={tenant.id}>
                          <BusinessCard
                            tenant={tenant}
                            meta={meta}
                            branches={branches}
                            proximity={cardNearby?.get(tenant.id)?.best}
                          />
                        </CollectionRailCard>
                      ))}
                    </CollectionRail>
                  ))}

                  <section aria-labelledby="all-businesses-heading" className={showRails && rails.length > 0 ? 'mt-2' : undefined}>
                    <h2
                      id="all-businesses-heading"
                      className="font-[var(--font-display)] text-lg sm:text-xl font-semibold text-[var(--fg)] mb-2"
                    >
                      {listHeading}
                    </h2>
                    {allWithMeta.length > 0 && (
                      <div className="mb-4">
                        <ResultToolbar
                          resultLabel={t('listedCount', { count: filtered.length })}
                          sortValue={sortBy}
                          sortOptions={sortOptions}
                          onSortChange={(v) => setSortBy(v as SortOption)}
                          sortAriaLabel={tMarket('sortResults')}
                        />
                      </div>
                    )}
                    {filtered.length > 0 ? (
                      <BusinessGrid
                        items={filtered}
                        compact={isMap}
                        nearby={cardNearby}
                        highlightedId={highlightedId}
                        onHover={isMap ? setHighlightedId : undefined}
                      />
                    ) : (
                      <EmptySearch
                        title={t('noBusinessesFound')}
                        description={
                          selectedCategory
                            ? t('noBusinessesCategory')
                            : hasActiveFilters(filters)
                              ? t('noMatchFilters')
                              : undefined
                        }
                        action={
                          (selectedCategory || hasActiveFilters(filters)) ? (
                            <Button onClick={clearAll}>{t('clearAllFilters')}</Button>
                          ) : undefined
                        }
                      />
                    )}
                  </section>
                </>
              )}
            </div>
          )}
          </div>
        </div>

        {/* Phase L3 — mobile list ⇄ map toggle */}
        {!isLoading && !isError && (
          <button
            type="button"
            onClick={() => replaceDiscoverQuery({ view: isMap ? 'list' : 'map' })}
            className="lg:hidden fixed left-1/2 z-40 -translate-x-1/2 inline-flex items-center gap-2 rounded-full bg-[var(--fg)] px-5 py-3 text-sm font-semibold text-[var(--bg)] shadow-xl"
            style={{ bottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}
            data-testid="discover-view-toggle"
          >
            {isMap ? <List className="h-4 w-4" aria-hidden="true" /> : <MapIcon className="h-4 w-4" aria-hidden="true" />}
            {isMap ? tNear('showList') : tNear('showMap')}
          </button>
        )}
      </main>

      <WherePanel
        open={whereOpen}
        onClose={() => setWhereOpen(false)}
        loc={loc}
        current={activeRegion?.name ?? null}
        businessCities={availableCities}
        cityCenter={cityCenter}
        onEverywhere={() => {
          setShowEverywhere(true)
          setArea(null)
        }}
      />

      <SearchOverlay
        open={overlayOpen}
        value={draftQuery}
        onChange={setDraftQuery}
        onClose={() => {
          ignoreFocusRef.current = true
          setOverlayOpen(false)
          setDraftQuery(searchQuery)
        }}
        onSubmit={commitSearch}
        onSelectSuggestion={handleSuggestion}
        recents={recents.items}
        onRemoveRecent={recents.remove}
        onClearRecents={recents.clear}
        suggestionGroups={suggestionGroups}
        placeholder={t('searchPlaceholder')}
        label={tMarket('searchBusinesses')}
        shortcuts={shortcutItems}
        onShortcut={(id) => {
          ignoreFocusRef.current = true
          setOverlayOpen(false)
          setSelectedCategory(id)
        }}
      />

      <FilterSheet
        open={showFilters}
        onClose={() => setShowFilters(false)}
        title={tSearch('filters')}
        dirty={filterCount > 0}
        onReset={resetAdvancedFilters}
      >
        {isMap && scopeItems.length > 1 && (
          <div className="lg:hidden">
            <FilterSection title={tNear('mapBusinessType')}>
              {scopeItems.map((s) => (
                <FilterChip key={s.id || 'all'} selected={selectedCategory === s.id || (!s.id && !selectedCategory)} onClick={() => setSelectedCategory(s.id)}>
                  {s.label}
                </FilterChip>
              ))}
            </FilterSection>
          </div>
        )}
        <FilterSection title={tMarket('priceLevel')}>
          {([1, 2, 3, 4] as const).map((p) => (
            <FilterChip
              key={p}
              selected={filters.priceLevels.includes(p)}
              onClick={() => setFilters((f) => ({ ...f, priceLevels: toggle(f.priceLevels, p) }))}
            >
              {PRICE_LEVEL_SYMBOLS[p]} · {tMarket(`priceLevels.${p}`)}
            </FilterChip>
          ))}
        </FilterSection>
        {categoryGroups.map(([label, categories]) => (
          <FilterSection key={label} title={label}>
            {categories.map((c) => (
              <FilterChip
                key={c.id}
                selected={filters.categories.includes(c.id)}
                onClick={() => setFilters((f) => ({ ...f, categories: toggle(f.categories, c.id) }))}
              >
                {c.name}
              </FilterChip>
            ))}
          </FilterSection>
        ))}
        {availableCities.length > 1 && (
          <FilterSection title={tMarket('city')}>
            {availableCities.map((c) => (
              <FilterChip
                key={c}
                selected={filters.cities.includes(c)}
                onClick={() => setFilters((f) => ({ ...f, cities: toggle(f.cities, c) }))}
              >
                {c}
              </FilterChip>
            ))}
          </FilterSection>
        )}
        <FilterSection title={tMarket('services')}>
          {SERVICE_OPTIONS.map(({ key, labelKey }) => (
            <FilterChip
              key={key}
              selected={filters.services.includes(key)}
              onClick={() => setFilters((f) => ({ ...f, services: toggle(f.services, key) }))}
            >
              {tMarket(labelKey)}
            </FilterChip>
          ))}
        </FilterSection>
        {availableAmenities.length > 0 && (
          <FilterSection title={tMarket('amenities')}>
            {availableAmenities.map((a) => (
              <FilterChip
                key={a}
                selected={filters.amenities.includes(a)}
                onClick={() => setFilters((f) => ({ ...f, amenities: toggle(f.amenities, a) }))}
              >
                {amenityName(a)}
              </FilterChip>
            ))}
          </FilterSection>
        )}
      </FilterSheet>

      {/* Map view is one screen: no footer to scroll the map away to. */}
      <div className={isMap ? 'hidden' : undefined}>
        <Footer />
      </div>
    </>
  )
}
