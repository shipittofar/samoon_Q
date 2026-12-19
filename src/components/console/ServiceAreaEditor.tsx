'use client'

/**
 * ServiceAreaEditor — where a branch serves customers. An owner keeps the
 * business-type default or sets their own area, in one of three shapes:
 *  - radius  — a circle around the branch pin;
 *  - region  — drawn on the map, one tap per corner;
 *  - city    — a city/region picked by name; its real border is stored.
 * Region and city are both saved as a polygon (city = polygon with a name),
 * so every "is the customer inside?" check treats them alike.
 */
import { useEffect, useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Loader2, Search, Trash2, Undo2 } from 'lucide-react'
import { ChoiceRow } from '@/components/admin/tenant-settings-controls'
import { MapViewLazy, type MapMarker } from '@/components/maps'
import { Input } from '@/components/ui/Input'
import { useTenantVertical } from '@/hooks/verticals'
import { readMapsSettings } from '@/lib/maps/config'
import { isValidGeoPoint, resolveBranchServiceArea } from '@/lib/geo'
import { cityBoundaryService, type CityBoundary } from '@/services/city-boundary.service'
import type { BranchCheckout, BranchServiceArea, GeoPoint, ServiceAreaMode } from '@/types/branch'

const MODES: ServiceAreaMode[] = ['delivery', 'on_site', 'visit_only']
const MIN_KM = 0.1
const MIN_REGION_POINTS = 3
const MAX_REGION_POINTS = 100
const SEARCH_DELAY_MS = 400

export type ServiceAreaKind = 'circle' | 'region' | 'city'
const KINDS: ServiceAreaKind[] = ['circle', 'region', 'city']

export function serviceAreaKind(area: BranchServiceArea): ServiceAreaKind {
  if (area.shape.type === 'circle') return 'circle'
  return area.shape.name ? 'city' : 'region'
}

export function ServiceAreaEditor({
  value,
  checkout,
  latitude,
  longitude,
  onChange,
}: {
  /** null/undefined → use the default (delivery radius or vertical default). */
  value: BranchServiceArea | null | undefined
  checkout: BranchCheckout
  latitude: number | null
  longitude: number | null
  onChange: (next: BranchServiceArea | null) => void
}) {
  const t = useTranslations('console')
  const tVerticals = useTranslations('verticals')
  const locale = useLocale()
  const vertical = useTenantVertical()
  const settings = useMemo(() => readMapsSettings(), [])
  const maxKm = settings.maxServiceRadiusKm

  const center = useMemo(() => {
    const p = { lat: Number(latitude), lng: Number(longitude) }
    return isValidGeoPoint(p) ? p : null
  }, [latitude, longitude])

  const effective = resolveBranchServiceArea({ serviceArea: value ?? undefined, checkout }, vertical, { maxRadiusKm: maxKm })
  const source: 'custom' | 'delivery' | 'default' = value
    ? 'custom'
    : effective.mode === 'delivery'
      ? 'delivery'
      : 'default'
  const radiusKm = effective.shape.type === 'circle' ? effective.shape.radiusKm : 0
  // What is being typed ("", "0", "0.") is not always a radius yet.
  const [typedRadius, setTypedRadius] = useState<string | null>(null)

  // The shape being edited; region/city are only saved once they are a real area.
  const [kind, setKind] = useState<ServiceAreaKind>(() => (value ? serviceAreaKind(value) : 'circle'))
  const [regionPoints, setRegionPoints] = useState<GeoPoint[]>(() =>
    value?.shape.type === 'polygon' && !value.shape.name ? value.shape.points : [],
  )
  const savedCity = value?.shape.type === 'polygon' && value.shape.name ? value.shape : null

  const base = value ?? effective
  const save = (shape: BranchServiceArea['shape'], mode: ServiceAreaMode = base.mode) =>
    // Distance bands only make sense for a radius.
    onChange({ mode, shape, ...(shape.type === 'circle' && base.zones ? { zones: base.zones } : {}) })

  const saveRadius = (km: number) => save({ type: 'circle', radiusKm: Math.min(Math.max(km, MIN_KM), maxKm) })

  const currentRadius = base.shape.type === 'circle' ? base.shape.radiusKm : radiusKm || 5

  const chooseKind = (next: ServiceAreaKind) => {
    setKind(next)
    if (next === 'circle') saveRadius(currentRadius)
    if (next === 'region' && regionPoints.length >= MIN_REGION_POINTS) save({ type: 'polygon', points: regionPoints })
    if (next === 'city' && savedCity) save(savedCity)
  }

  const setRegion = (points: GeoPoint[]) => {
    setRegionPoints(points)
    if (points.length >= MIN_REGION_POINTS) save({ type: 'polygon', points })
  }

  // City search
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<CityBoundary[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState(false)
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setResults([])
      setSearching(false)
      setSearchError(false)
      return
    }
    let cancelled = false
    setSearching(true)
    const timer = window.setTimeout(() => {
      cityBoundaryService
        .search(q, locale)
        .then((r) => {
          if (cancelled) return
          setResults(r)
          setSearchError(false)
        })
        .catch(() => {
          if (!cancelled) setSearchError(true)
        })
        .finally(() => {
          if (!cancelled) setSearching(false)
        })
    }, SEARCH_DELAY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, locale])

  const pickCity = (city: CityBoundary) => {
    save({ type: 'polygon', name: city.name, points: city.points })
    setQuery('')
    setResults([])
  }

  // What the map shows
  const editing = value ? kind : serviceAreaKind(effective)
  const shownPolygon: GeoPoint[] | null =
    editing === 'region'
      ? regionPoints.length >= 2 ? regionPoints : null
      : editing === 'city'
        ? savedCity?.points ?? null
        : null
  const markers = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = center ? [{ id: 'branch', position: center, emoji: vertical.emoji }] : []
    if (value && kind === 'region') {
      regionPoints.forEach((p, i) => out.push({ id: `corner-${i}`, position: p, emoji: '•', label: String(i + 1) }))
    }
    return out
  }, [center, vertical.emoji, value, kind, regionPoints])
  const fitKey =
    editing === 'city' && savedCity
      ? `city:${savedCity.name}:${savedCity.points.length}`
      : editing === 'region' && regionPoints.length >= MIN_REGION_POINTS
        ? 'region'
        : undefined

  const summary =
    effective.shape.type === 'circle'
      ? t('serviceArea.effective', { mode: t(`serviceArea.modes.${effective.mode}`), radius: radiusKm, source: t(`serviceArea.sources.${source}`) })
      : t('serviceArea.effectiveArea', {
          mode: t(`serviceArea.modes.${effective.mode}`),
          area: effective.shape.name ?? t('serviceArea.drawnRegion'),
          source: t(`serviceArea.sources.${source}`),
        })

  return (
    <div className="space-y-5" data-testid="service-area-editor">
      <ChoiceRow
        legend={t('branchEdit.serviceArea.source')}
        value={value ? 'custom' : 'default'}
        options={[
          { value: 'default', label: t('serviceArea.useDefault', { vertical: tVerticals(`labels.${vertical.key}`) }) },
          { value: 'custom', label: t('serviceArea.custom') },
        ]}
        onChange={(next) => {
          if (next === 'custom') {
            setKind('circle')
            saveRadius(currentRadius)
          } else onChange(null)
        }}
      />

      {value && (
        <>
          <ChoiceRow
            legend={t('serviceArea.mode')}
            value={value.mode}
            options={MODES.map((mode) => ({ value: mode, label: t(`serviceArea.modes.${mode}`) }))}
            onChange={(mode) => save(value.shape, mode as ServiceAreaMode)}
          />
          <ChoiceRow
            legend={t('serviceArea.shape')}
            value={kind}
            options={KINDS.map((k) => ({ value: k, label: t(`serviceArea.shapes.${k}`) }))}
            onChange={(k) => chooseKind(k as ServiceAreaKind)}
          />

          {kind === 'circle' && (
            <div className="max-w-xs">
              <Input
                id="service-area-radius"
                type="number"
                inputMode="decimal"
                dir="ltr"
                min={MIN_KM}
                max={maxKm}
                step="any"
                label={t('serviceArea.radiusKm')}
                hint={t('serviceArea.maxRadiusHint', { max: maxKm })}
                value={typedRadius ?? (value.shape.type === 'circle' ? value.shape.radiusKm : '')}
                onChange={(e) => {
                  setTypedRadius(e.target.value)
                  const n = parseFloat(e.target.value)
                  if (n >= MIN_KM) saveRadius(n)
                }}
                onBlur={() => setTypedRadius(null)}
              />
            </div>
          )}

          {kind === 'region' && (
            <div className="space-y-2" data-testid="service-area-region">
              <p className="text-sm text-[var(--fg-secondary)]">{t('serviceArea.regionHint')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-[var(--fg-muted)]">{t('serviceArea.regionPoints', { count: regionPoints.length })}</span>
                <button
                  type="button"
                  onClick={() => setRegion(regionPoints.slice(0, -1))}
                  disabled={regionPoints.length === 0}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--card-hover)] disabled:opacity-50"
                >
                  <Undo2 className="h-4 w-4" aria-hidden="true" />
                  {t('serviceArea.undoPoint')}
                </button>
                <button
                  type="button"
                  onClick={() => setRegion([])}
                  disabled={regionPoints.length === 0}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--card-hover)] disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t('serviceArea.clearRegion')}
                </button>
              </div>
              {regionPoints.length < MIN_REGION_POINTS && (
                <p className="text-xs text-[var(--warning-text)]" role="status">
                  {t('serviceArea.regionNeedsPoints', { min: MIN_REGION_POINTS })}
                </p>
              )}
            </div>
          )}

          {kind === 'city' && (
            <div className="space-y-2" data-testid="service-area-city">
              {savedCity && (
                <p className="text-sm text-[var(--fg)]">
                  {t('serviceArea.cityChosen', { name: savedCity.name })}
                </p>
              )}
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('serviceArea.citySearchPlaceholder')}
                  aria-label={t('serviceArea.citySearch')}
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] ps-9 pe-9 text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
                {searching && (
                  <Loader2 className="absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--fg-muted)]" aria-hidden="true" />
                )}
              </div>
              {searchError && <p className="text-xs text-[var(--danger-text)]" role="alert">{t('serviceArea.cityError')}</p>}
              {!searching && !searchError && query.trim().length >= 2 && results.length === 0 && (
                <p className="text-xs text-[var(--fg-muted)]">{t('serviceArea.cityNone')}</p>
              )}
              {results.length > 0 && (
                <ul className="max-w-md divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)]">
                  {results.map((city) => (
                    <li key={city.id}>
                      <button
                        type="button"
                        onClick={() => pickCity(city)}
                        className="block w-full px-3 py-2 text-start text-sm hover:bg-[var(--card-hover)]"
                      >
                        <span className="font-medium text-[var(--fg)]">{city.name}</span>
                        <span className="block truncate text-xs text-[var(--fg-muted)]">{city.displayName}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {!savedCity && <p className="text-xs text-[var(--fg-muted)]">{t('serviceArea.cityHint')}</p>}
            </div>
          )}
        </>
      )}

      <p className="text-sm text-[var(--fg-secondary)]" data-testid="service-area-summary">
        {summary}
      </p>

      {center ? (
        <MapViewLazy
          center={center}
          markers={markers}
          circles={editing === 'circle' ? [{ id: 'area', center, radiusKm, mode: effective.mode }] : []}
          polygons={shownPolygon ? [{ id: 'area', points: shownPolygon, mode: effective.mode }] : []}
          fitToCircle={editing === 'circle'}
          fitMarkersKey={fitKey}
          fitPoints={shownPolygon ?? undefined}
          onMapClick={
            value && kind === 'region'
              ? (p) => {
                  if (regionPoints.length < MAX_REGION_POINTS) setRegion([...regionPoints, p])
                }
              : undefined
          }
          scrollWheelZoom={false}
          ariaLabel={t('serviceArea.mapAria')}
          className={`w-full overflow-hidden rounded-xl border border-[var(--border)] ${value && kind === 'region' ? 'h-80 cursor-crosshair' : 'h-64'}`}
        />
      ) : (
        <p className="text-sm text-[var(--fg-muted)]">{t('serviceArea.noLocation')}</p>
      )}
    </div>
  )
}
