'use client'

/**
 * DiscoverMap — the map half of Discover's split view: one pin per branch,
 * the customer's blue dot, card ↔ pin highlight.
 *
 * A city the customer picked is drawn as its border, and the map fits it;
 * "Remove boundary" drops it, and from then on the visible map area decides
 * the results — moving the map updates them by itself (no "search this area").
 */
import { useMemo, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { X } from 'lucide-react'
import { MapViewLazy, type MapMarker } from '@/components/maps'
import type { GeoPoint } from '@/types/branch'
import { distanceKm, type GeoBounds } from '@/lib/geo'
import { resolveVertical } from '@/verticals'
import type { NearbyInput, NearbyResult } from '@/lib/nearby'
import { cn } from '@/utils'

/**
 * When the customer is located the map is about *them*: fit their position
 * plus the results within this distance; farther results stay reachable by
 * panning but never pull the view away to another city.
 */
const FIT_AROUND_USER_KM = 25

export interface DiscoverRegion {
  name: string
  points: GeoPoint[]
}

export interface DiscoverMapProps<T extends NearbyInput & { tenant: { name: string } }> {
  results: NearbyResult<T>[]
  user: GeoPoint | null
  userLabel?: string
  highlightedTenantId?: string | null
  /** Glide the map to this business's branch (the card under the pointer). */
  focusTenantId?: string | null
  onSelectTenant?: (tenantId: string) => void
  /** The chosen city: drawn and fitted; results stay inside it. */
  region?: DiscoverRegion | null
  /** "Remove boundary": called with the visible area, which then drives the results. */
  onClearRegion?: (area: { center: GeoPoint; bounds: GeoBounds }) => void
  /** The customer moved the map (no region active): the visible area, at once. */
  onAreaChange?: (area: { center: GeoPoint; bounds: GeoBounds }) => void
  /** Pins as small labels (name + rating) instead of round emoji pins. */
  pillOf?: (item: T) => { title: string; sub?: string }
  /** false while the visible area drives the results — keep the customer's view. */
  autoFit?: boolean
  className?: string
  /** Extra classes for the map frame (e.g. no rounded border when it fills a phone screen). */
  mapClassName?: string
  /** Extra classes for the "Remove boundary" button (e.g. move it below floating controls). */
  regionButtonClassName?: string
}

/** After a fit, view changes this soon are still the fit settling (not a glide). */
const SETTLE_MS = 1500
const centerOf = ([s, w, n, e]: GeoBounds): GeoPoint => ({ lat: (s + n) / 2, lng: (w + e) / 2 })

export function DiscoverMap<T extends NearbyInput & { tenant: { name: string } }>({
  results,
  user,
  userLabel,
  highlightedTenantId,
  focusTenantId,
  onSelectTenant,
  region,
  onClearRegion,
  onAreaChange,
  pillOf,
  autoFit = true,
  className,
  mapClassName,
  regionButtonClassName,
}: DiscoverMapProps<T>) {
  const t = useTranslations('nearby')
  const viewRef = useRef<GeoBounds | null>(null)
  const fitAtRef = useRef(0)

  const places = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = []
    for (const r of results) {
      const emoji = resolveVertical(r.item.tenant.businessTypes).emoji
      const many = r.item.branches.length > 1
      const pill = pillOf?.(r.item)
      for (const b of r.branches) {
        out.push({
          id: `${r.item.tenant.id}::${b.branchId}`,
          position: b.point,
          emoji,
          pill,
          label: many ? `${r.item.tenant.name} — ${b.branchName}` : r.item.tenant.name,
          highlighted: r.item.tenant.id === highlightedTenantId,
        })
      }
    }
    return out
  }, [results, highlightedTenantId, pillOf])

  const markers = useMemo<MapMarker[]>(
    () => (user ? [...places, { id: 'me', position: user, variant: 'user', label: userLabel ?? t('youAreHere') }] : places),
    [places, user, userLabel, t],
  )

  // Refit only when the result set (not the highlight) changes — or to the chosen city.
  const placeKey = useMemo(() => places.map((p) => p.id).sort().join(','), [places])
  const regionKey = region ? `region:${region.name}:${region.points.length}:${region.points[0]?.lat}` : ''
  const fitPoints = useMemo(() => {
    if (region?.points.length) return region.points
    const pts = places.map((p) => p.position)
    if (!user) return pts
    return [user, ...pts.filter((p) => distanceKm(p, user) <= FIT_AROUND_USER_KM)]
  }, [places, user, region])
  const fitKey = region
    ? regionKey
    : autoFit
      ? `${placeKey}|${user ? `${user.lat.toFixed(3)},${user.lng.toFixed(3)}` : ''}`
      : undefined

  // The branch to glide to: the business's best (in-scope) branch.
  const focusPoint = useMemo<GeoPoint | null>(() => {
    if (!focusTenantId) return null
    const r = results.find((x) => x.item.tenant.id === focusTenantId)
    return r?.best?.point ?? null
  }, [results, focusTenantId])

  const polygons = useMemo(
    () => (region?.points.length ? [{ id: 'region', points: region.points, color: '#1c1917', fillOpacity: 0.08 }] : []),
    [region],
  )

  const center = region?.points[0] ?? user ?? places[0]?.position ?? { lat: 35.6892, lng: 51.389 }

  return (
    <div className={cn('relative', className)} data-testid="discover-map">
      <MapViewLazy
        center={center}
        zoom={13}
        markers={markers}
        polygons={polygons}
        cluster
        // The view is ours (fits, the customer's panning): never snap back to a centre.
        keepView
        fitMarkersKey={fitKey}
        fitPoints={fitPoints}
        focusPoint={focusPoint}
        onMarkerClick={(id) => {
          const tenantId = id.split('::')[0]
          if (tenantId && tenantId !== 'me') onSelectTenant?.(tenantId)
        }}
        onViewChange={(b) => {
          viewRef.current = b
          // The map can still settle (its box finishes sizing) right after a fit.
          if (!region && Date.now() - fitAtRef.current < SETTLE_MS) onAreaChange?.({ center: centerOf(b), bounds: b })
        }}
        // With no city boundary the list is "what the map shows" from the first view on.
        onFit={(b) => {
          viewRef.current = b
          fitAtRef.current = Date.now()
          if (!region) onAreaChange?.({ center: centerOf(b), bounds: b })
        }}
        onUserPan={(c, _zoom, bounds) => {
          viewRef.current = bounds
          if (!region) onAreaChange?.({ center: c, bounds })
        }}
        className={cn('h-full w-full overflow-hidden rounded-2xl border border-[var(--border)]', mapClassName)}
        ariaLabel={t('mapAria')}
      />
      {region && onClearRegion && (
        <button
          type="button"
          onClick={() => {
            const b = viewRef.current
            if (b) onClearRegion({ center: centerOf(b), bounds: b })
          }}
          className={cn(
            'absolute left-1/2 top-3 z-[1100] inline-flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full bg-[var(--card)] px-3.5 text-[13px] font-semibold text-[var(--fg)] shadow-md ring-1 ring-[var(--border)] hover:bg-[var(--card-hover)]',
            regionButtonClassName,
          )}
          data-testid="remove-boundary"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          {t('removeBoundary')}
        </button>
      )}
    </div>
  )
}
