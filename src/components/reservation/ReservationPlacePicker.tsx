'use client'

/**
 * Reservation page with no business chosen: pick where to book.
 *
 * Two ways in — search businesses by name, or "near me" from the current
 * location or a saved address (nearest first). Only branches whose own
 * reservation switch is on are listed (lib/reservation-rule). Picking one
 * opens that branch's reservation page, branch already chosen.
 */
import { useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { usePathname } from 'next/navigation'
import { AlertCircle, ChevronRight, Home, LocateFixed, MapPin, Navigation, Search, Store } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui'
import { useReservationPlaces } from '@/hooks'
import { locateOnce, type LocateResult } from '@/hooks/location'
import { useAuthStore } from '@/stores'
import { addressService } from '@/services/address.service'
import { STALE_TIME } from '@/constants'
import { isValidGeoPoint } from '@/lib/geo'
import { formatDistance } from '@/lib/travel'
import {
  filterReservationPlaces,
  reservationHref,
  sortReservationPlacesByDistance,
  type ReservationPlace,
} from '@/lib/reservations'
import { cn } from '@/utils'
import type { GeoPoint } from '@/types/branch'
import type { UserAddress } from '@/types/address'

type Mode = 'search' | 'nearby'
type Origin = { kind: 'device'; point: GeoPoint } | { kind: 'address'; id: string; label: string; point: GeoPoint }
type LocateFailure = Extract<LocateResult, { ok: false }>['reason']

function addressPoint(a: UserAddress): GeoPoint | null {
  if (a.latitude == null || a.longitude == null) return null
  const p = { lat: Number(a.latitude), lng: Number(a.longitude) }
  return isValidGeoPoint(p) ? p : null
}

function addressLabel(a: UserAddress): string {
  return a.custom_label?.trim() || a.formatted_address?.trim() || [a.street, a.city].filter(Boolean).join('، ')
}

export function ReservationPlacePicker() {
  const t = useTranslations('reservation')
  const tNearby = useTranslations('nearby')
  const tCommon = useTranslations('common')
  const pathname = usePathname()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [mode, setMode] = useState<Mode>('search')
  const [query, setQuery] = useState('')
  const [origin, setOrigin] = useState<Origin | null>(null)
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState<LocateFailure | null>(null)
  const ids = useId()

  const { data: places, isPending, isError, refetch } = useReservationPlaces()

  // Saved addresses only for a signed-in visitor (the list needs a session).
  const { data: addresses } = useQuery({
    queryKey: ['addresses', 'reservation-picker'],
    queryFn: async () => (await addressService.list({ page_size: 50 })).results,
    enabled: isAuthenticated && mode === 'nearby',
    staleTime: STALE_TIME,
  })
  const savedAddresses = useMemo(
    () => (addresses ?? []).filter((a) => !a.is_deleted && addressPoint(a) !== null),
    [addresses],
  )

  const searchResults = useMemo(() => filterReservationPlaces(places ?? [], query), [places, query])
  const nearbyResults = useMemo(
    () => (origin ? sortReservationPlacesByDistance(places ?? [], origin.point) : []),
    [places, origin],
  )

  const locateMe = async () => {
    setLocating(true)
    setLocateError(null)
    const result = await locateOnce()
    setLocating(false)
    if (result.ok) setOrigin({ kind: 'device', point: result.fix.point })
    else setLocateError(result.reason)
  }

  const tabClass = (active: boolean) =>
    cn(
      'flex-1 inline-flex items-center justify-center gap-2 h-11 px-3 rounded-xl text-sm font-medium transition-colors',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
      active
        ? 'bg-[var(--card)] text-[var(--fg)] shadow-sm'
        : 'text-[var(--fg-muted)] hover:text-[var(--fg)]',
    )

  return (
    <div className="pb-16" data-testid="reservation-place-picker">
      <div className="bg-gradient-to-b from-[var(--accent-subtle)] to-transparent py-10 sm:py-12">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
          <p className="text-sm font-medium text-[var(--accent-text)] uppercase tracking-widest mb-2">{t('reservationsLabel')}</p>
          <h1 className="font-[var(--font-display)] text-3xl sm:text-4xl font-bold text-[var(--fg)] mb-3">{t('pickerTitle')}</h1>
          <p className="text-[var(--fg-muted)] max-w-lg mx-auto">{t('pickerDesc')}</p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 mt-6 space-y-5">
        <div role="tablist" aria-label={t('pickerTabsAria')} className="flex gap-1 p-1 rounded-2xl bg-[var(--card-hover)] border border-[var(--border)]">
          <button
            type="button"
            role="tab"
            id={`${ids}-tab-search`}
            aria-selected={mode === 'search'}
            aria-controls={`${ids}-panel`}
            className={tabClass(mode === 'search')}
            onClick={() => setMode('search')}
          >
            <Search className="h-4 w-4" aria-hidden="true" /> {t('tabSearch')}
          </button>
          <button
            type="button"
            role="tab"
            id={`${ids}-tab-nearby`}
            aria-selected={mode === 'nearby'}
            aria-controls={`${ids}-panel`}
            className={tabClass(mode === 'nearby')}
            onClick={() => setMode('nearby')}
          >
            <Navigation className="h-4 w-4" aria-hidden="true" /> {t('tabNearby')}
          </button>
        </div>

        <div role="tabpanel" id={`${ids}-panel`} aria-labelledby={`${ids}-tab-${mode}`} className="space-y-4">
          {mode === 'search' ? (
            <div className="relative">
              <label htmlFor={`${ids}-q`} className="sr-only">{t('searchLabel')}</label>
              <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-4 h-4 w-4 text-[var(--fg-subtle)]" aria-hidden="true" />
              <input
                id={`${ids}-q`}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('searchPlaceholder')}
                autoComplete="off"
                className="w-full h-12 ps-11 pe-4 rounded-2xl border border-[var(--border)] bg-[var(--input-bg)] text-base sm:text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40 focus:border-[var(--focus-ring)]"
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3">
              <Button
                type="button"
                variant={origin?.kind === 'device' ? 'default' : 'secondary'}
                className="w-full sm:w-auto"
                loading={locating}
                leftIcon={<LocateFixed className="h-4 w-4" />}
                onClick={() => { void locateMe() }}
              >
                {locating ? t('locating') : t('useMyLocation')}
              </Button>
              {locateError && (
                <p role="alert" className="text-sm text-[var(--danger-text)] flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                  {t(`locateError.${locateError}`)}
                </p>
              )}
              {isAuthenticated ? (
                savedAddresses.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-[var(--fg-muted)] mb-2">{t('savedAddresses')}</p>
                    <div className="flex flex-wrap gap-2">
                      {savedAddresses.map((a) => {
                        const active = origin?.kind === 'address' && origin.id === a.id
                        return (
                          <button
                            key={a.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setOrigin({ kind: 'address', id: a.id, label: addressLabel(a), point: addressPoint(a)! })}
                            className={cn(
                              'inline-flex max-w-full items-center gap-1.5 h-9 px-3 rounded-xl border text-sm transition-colors',
                              active
                                ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                                : 'border-[var(--border)] text-[var(--fg)] hover:border-[var(--accent-border)]',
                            )}
                          >
                            <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{addressLabel(a)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              ) : (
                <p className="text-sm text-[var(--fg-muted)]">
                  <Link href={`/login?redirect=${encodeURIComponent(pathname)}`} className="text-[var(--accent-text)] font-medium hover:underline">
                    {t('signIn')}
                  </Link>{' '}
                  {t('signInForAddresses')}
                </p>
              )}
            </div>
          )}

          {isPending ? (
            <div className="space-y-3" role="status" aria-busy="true" aria-label={t('loadingAria')}>
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-2xl" />)}
            </div>
          ) : isError ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 text-center space-y-3">
              <AlertCircle className="h-8 w-8 mx-auto text-[var(--danger-text)]" aria-hidden="true" />
              <p className="text-[var(--fg-muted)]">{t('pickerLoadFailed')}</p>
              <Button variant="secondary" onClick={() => { void refetch() }}>{tCommon('retry')}</Button>
            </div>
          ) : (places ?? []).length === 0 ? (
            <EmptyNote icon={<Store className="h-8 w-8" aria-hidden="true" />} text={t('noReservationPlaces')} />
          ) : mode === 'search' ? (
            searchResults.length === 0 ? (
              <EmptyNote icon={<Search className="h-8 w-8" aria-hidden="true" />} text={t('noPlaceMatch', { query: query.trim() })} />
            ) : (
              <PlaceList places={searchResults} summary={t('placesCount', { count: searchResults.length })} />
            )
          ) : !origin ? (
            <EmptyNote icon={<MapPin className="h-8 w-8" aria-hidden="true" />} text={t('chooseOrigin')} />
          ) : nearbyResults.length === 0 ? (
            <EmptyNote icon={<MapPin className="h-8 w-8" aria-hidden="true" />} text={t('noNearbyPlaces')} />
          ) : (
            <PlaceList
              places={nearbyResults}
              summary={origin.kind === 'device' ? t('nearYourLocation') : t('nearAddress', { label: origin.label })}
              distanceLabel={(km) => {
                const d = formatDistance(km)
                return tNearby(`distance_${d.unit}`, { value: d.value })
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}

function EmptyNote({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--border)] p-8 text-center text-[var(--fg-muted)] space-y-2">
      <div className="flex justify-center text-[var(--fg-subtle)]">{icon}</div>
      <p className="text-sm">{text}</p>
    </div>
  )
}

function PlaceList({
  places,
  summary,
  distanceLabel,
}: {
  places: (ReservationPlace & { distanceKm?: number })[]
  summary: string
  distanceLabel?: (km: number) => string
}) {
  const t = useTranslations('reservation')
  return (
    <div className="space-y-2">
      <p className="text-xs text-[var(--fg-muted)]" aria-live="polite">{summary}</p>
      <ul className="space-y-2">
        {places.map((p) => (
          <li key={p.branchId}>
            <Link
              href={reservationHref(p)}
              data-testid="reservation-place"
              className="group flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 sm:p-4 transition-colors hover:border-[var(--accent-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[var(--accent-subtle)] flex items-center justify-center text-lg font-bold text-[var(--accent-text)]">
                {p.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.logo} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <span aria-hidden="true">{p.tenantName.trim().charAt(0)}</span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-[var(--fg)] truncate">{p.tenantName}</span>
                <span className="block text-sm text-[var(--fg-muted)] truncate">
                  {[p.branchName, p.city].filter(Boolean).join(' · ')}
                </span>
                {(distanceLabel && p.distanceKm !== undefined) || p.openNow ? (
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    {distanceLabel && p.distanceKm !== undefined && (
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--fg)]">
                        <Navigation className="h-3 w-3 text-[var(--accent-text)]" aria-hidden="true" />
                        {distanceLabel(p.distanceKm)}
                      </span>
                    )}
                    {p.openNow && <span className="text-[var(--success-text)]">{t('placeOpenNow')}</span>}
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 inline-flex items-center gap-1 text-sm font-medium text-[var(--accent-text)]">
                <span className="hidden sm:inline">{t('bookHere')}</span>
                <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
