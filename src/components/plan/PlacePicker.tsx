'use client'

/**
 * Day route — pick places without typing (screen 1). Tap a kind of place to
 * see the nearest ones, or type part of a name; each result is one branch the
 * customer adds themself. Nothing is guessed for them.
 */
import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Plus, Search } from 'lucide-react'
import type { GeoPoint } from '@/types/branch'
import type { DiscoverItem } from '@/lib/discover-adapter'
import { distanceKm, isValidGeoPoint } from '@/lib/geo'
import { normalizeSearchText } from '@/lib/search-normalize'
import { BUSINESS_TYPE_LABELS } from '@/types/marketplace'
import { resolveVertical } from '@/verticals'
import { useDayPlanStore } from '@/stores/day-plan-store'
import { MAX_TASKS } from '@/lib/planner/plan'
import { cn } from '@/utils'

export const PICKER_RESULTS = 6

export interface PlaceOption {
  tenantId: string
  tenantName: string
  branchId: string
  branchName: string
  businessTypes: string[]
  openNow: boolean
  km: number
}

/** Located, listed branches, nearest first; optionally of one kind or matching a name. */
export function placeOptions(
  items: readonly DiscoverItem[],
  start: GeoPoint,
  filter: { businessType?: string | null; query?: string },
): PlaceOption[] {
  const q = normalizeSearchText(filter.query ?? '')
  const out: PlaceOption[] = []
  for (const item of items) {
    if (filter.businessType && !item.tenant.businessTypes.includes(filter.businessType)) continue
    for (const b of item.branches) {
      if (b.marketplaceVisible === false || b.latitude == null || b.longitude == null) continue
      const point = { lat: Number(b.latitude), lng: Number(b.longitude) }
      if (!isValidGeoPoint(point)) continue
      if (q && !normalizeSearchText(`${item.tenant.name} ${b.name}`).includes(q)) continue
      out.push({
        tenantId: item.tenant.id,
        tenantName: item.tenant.name,
        branchId: b.id,
        branchName: b.name,
        businessTypes: item.tenant.businessTypes,
        openNow: b.openNow,
        km: distanceKm(start, point),
      })
    }
  }
  return out.sort((a, b) => a.km - b.km).slice(0, PICKER_RESULTS)
}

export function PlacePicker({ items, start, isLoading }: { items: readonly DiscoverItem[]; start: GeoPoint; isLoading: boolean }) {
  const t = useTranslations('planner')
  const tMarket = useTranslations('marketplace')
  const addPlace = useDayPlanStore((s) => s.addPlace)
  const tasks = useDayPlanStore((s) => s.tasks)
  const full = tasks.length >= MAX_TASKS
  const [kind, setKind] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const kinds = useMemo(() => {
    const seen = new Set<string>()
    items.forEach((i) => i.tenant.businessTypes.forEach((b) => seen.add(b)))
    return [...seen]
  }, [items])
  const label = (bt: string) => (BUSINESS_TYPE_LABELS[bt] ? tMarket(`businessTypes.${bt}`) : bt)

  const searching = normalizeSearchText(query).length >= 2
  const results = useMemo(
    () => (searching || kind ? placeOptions(items, start, searching ? { query } : { businessType: kind }) : []),
    [items, start, kind, query, searching],
  )
  const inRoute = new Set(tasks.map((x) => x.branchId).filter(Boolean))
  const distance = (km: number) =>
    km < 1 ? t('distanceM', { value: Math.round(km * 100) * 10 }) : t('distanceKm', { value: km.toFixed(1) })

  return (
    <div className="space-y-3" data-testid="plan-place-picker">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('kindsAria')}>
        {kinds.map((bt) => (
          <button
            key={bt}
            type="button"
            aria-pressed={kind === bt && !searching}
            onClick={() => {
              setQuery('')
              setKind(kind === bt ? null : bt)
            }}
            className={cn(
              'inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 text-sm',
              kind === bt && !searching
                ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'border-[var(--border)] bg-[var(--card)] text-[var(--fg)] hover:bg-[var(--card-hover)]',
            )}
          >
            <span aria-hidden="true">{resolveVertical([bt]).emoji}</span>
            {label(bt)}
          </button>
        ))}
      </div>

      <label className="relative block">
        <span className="sr-only">{t('searchLabel')}</span>
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-subtle)]" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('searchPlaceholder')}
          className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] ps-9 pe-3 text-sm text-[var(--fg)]"
        />
      </label>

      {(searching || kind) && (
        <div aria-live="polite">
          {isLoading ? (
            <p className="text-sm text-[var(--fg-muted)]">…</p>
          ) : results.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-sm text-[var(--fg-muted)]">{t('noPlaces')}</p>
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--card)]" data-testid="plan-place-results">
              {results.map((p) => {
                const added = inRoute.has(p.branchId)
                const name = p.branchName ? `${p.tenantName} · ${p.branchName}` : p.tenantName
                return (
                  <li key={p.branchId} className="flex items-center gap-3 px-3 py-2.5">
                    <span className="text-xl" aria-hidden="true">{resolveVertical(p.businessTypes).emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-[var(--fg)]">
                        {p.tenantName}
                        {p.branchName && <span className="font-normal text-[var(--fg-muted)]"> · {p.branchName}</span>}
                      </p>
                      <p className="text-xs text-[var(--fg-muted)]">
                        {distance(p.km)} · <span className={p.openNow ? 'text-[var(--success-text)]' : ''}>{p.openNow ? t('openNow') : t('closedNow')}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={added || full}
                      onClick={() => addPlace(p)}
                      aria-label={added ? t('inRouteNamed', { name }) : t('addNamed', { name })}
                      className={cn(
                        'inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full px-3 text-sm font-medium',
                        added ? 'text-[var(--success-text)]' : 'border border-[var(--border)] hover:bg-[var(--card-hover)] disabled:opacity-50',
                      )}
                    >
                      {added ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                      {added ? t('inRoute') : t('addPlace')}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
      {full && <p className="text-xs text-[var(--fg-subtle)]">{t('routeFull', { max: MAX_TASKS })}</p>}
    </div>
  )
}
