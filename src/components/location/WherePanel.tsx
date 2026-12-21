'use client'

/**
 * WherePanel — Discover's "Where" choice. The customer picks a city from a
 * searchable list (never typed free-hand), a recent or popular city, their
 * device position, a point on the map, or "everywhere".
 *
 * Picking a city stores its border with the location: results then stay in
 * that city and around it (see DiscoverClientPage).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { ChevronLeft, Clock, Crosshair, Globe2, Loader2, MapPin, Search, X } from 'lucide-react'
import { CITIES, cityName } from '@/data/cities'
import { normalizeSearch } from '@/components/ui/SearchSelect'
import { cityBoundaryService, type CityBoundary } from '@/services/city-boundary.service'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useLocationStore } from '@/stores/location-store'
import { useSearchHistory } from '@/components/search/useRecentSearches'
import { polygonCenter } from '@/lib/geo'
import type { GeoPoint } from '@/types/branch'
import type { UseUserLocationResult } from '@/hooks/location'
import { LocationPickerModal } from './LocationPickerModal'
import { cn } from '@/utils'

/** Places picked before: signed in, the most used first; a guest, the latest first (lib/search-history). */
const MAX_RECENT = 6
/** Well-known cities offered before anything is typed (after the ones businesses are in). */
const POPULAR_FA = ['تهران', 'مشهد', 'اصفهان', 'شیراز', 'تبریز', 'رامسر', 'رشت', 'کیش']

type CityOption = { name: string; hint?: string; place?: CityBoundary }

export function WherePanel({
  open,
  onClose,
  loc,
  current,
  businessCities,
  cityCenter,
  onEverywhere,
}: {
  open: boolean
  onClose: () => void
  loc: UseUserLocationResult
  /** The chosen city's name, shown as a removable token. */
  current?: string | null
  /** Cities businesses are in (offered first). */
  businessCities: string[]
  /** Fallback centre of a city from its businesses, when the map server has no border. */
  cityCenter: (name: string) => GeoPoint | null
  onEverywhere: () => void
}) {
  const t = useTranslations('where')
  const locale = useLocale()
  const setManual = useLocationStore((s) => s.setManual)
  const [query, setQuery] = useState('')
  const history = useSearchHistory('place', 'where')
  const recent = history.items.slice(0, MAX_RECENT)
  const [busy, setBusy] = useState<string | null>(null)
  const [picker, setPicker] = useState<null | 'device' | 'map'>(null)
  const [remote, setRemote] = useState<CityBoundary[]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setRemote([])
    const id = window.setTimeout(() => inputRef.current?.focus(), 30)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  // A business city stored as "Tehran" or "تهران" is one city, shown in the page's language.
  const shownName = useCallback(
    (raw: string) => {
      const v = raw.trim()
      const low = v.toLowerCase()
      const c = Object.values(CITIES).flat().find((x) => x.fa === v || x.en.toLowerCase() === low)
      return c ? cityName(c, locale) : v
    },
    [locale],
  )
  const ownCities = useMemo(() => [...new Set(businessCities.map(shownName).filter(Boolean))], [businessCities, shownName])

  const allCities = useMemo(() => {
    const names = new Map<string, string[]>()
    for (const c of Object.values(CITIES).flat()) names.set(cityName(c, locale), [c.fa, c.en])
    for (const n of ownCities) if (!names.has(n)) names.set(n, [n])
    return names
  }, [locale, ownCities])

  const popular = useMemo(() => {
    const out: string[] = []
    const add = (n: string) => {
      if (n && !out.includes(n)) out.push(n)
    }
    ownCities.forEach(add)
    POPULAR_FA.forEach((fa) => {
      const c = CITIES.IR?.find((x) => x.fa === fa)
      add(c ? cityName(c, locale) : fa)
    })
    return out.slice(0, 10)
  }, [ownCities, locale])

  const needle = normalizeSearch(query.trim())
  const localMatches = useMemo<CityOption[]>(() => {
    if (!needle) return []
    const out: CityOption[] = []
    for (const [name, terms] of allCities) {
      if (terms.some((x) => normalizeSearch(x).includes(needle))) out.push({ name })
      if (out.length >= 8) break
    }
    return out
  }, [needle, allCities])

  // Places the list doesn't have: ask the map server (debounced).
  const debounced = useDebouncedValue(query.trim(), 350)
  useEffect(() => {
    if (!open || debounced.length < 2) {
      setRemote([])
      return
    }
    let cancelled = false
    cityBoundaryService
      .search(debounced, locale)
      .then((r) => {
        if (!cancelled) setRemote(r)
      })
      .catch(() => {
        if (!cancelled) setRemote([])
      })
    return () => {
      cancelled = true
    }
  }, [debounced, locale, open])

  const matches = useMemo<CityOption[]>(() => {
    const seen = new Set(localMatches.map((m) => m.name))
    const extra = remote.filter((p) => !seen.has(p.name)).slice(0, 5).map((p) => ({ name: p.name, hint: p.displayName, place: p }))
    return [...localMatches, ...extra]
  }, [localMatches, remote])

  const choose = useCallback(
    async (opt: CityOption) => {
      setBusy(opt.name)
      try {
        let points = opt.place?.points ?? []
        if (points.length < 3) {
          const found = await cityBoundaryService.search(opt.name, locale).catch(() => [] as CityBoundary[])
          const best = found.find((p) => normalizeSearch(p.name) === normalizeSearch(opt.name)) ?? found[0]
          points = best?.points ?? []
        }
        const center = points.length >= 3 ? polygonCenter(points) : cityCenter(opt.name)
        if (!center) {
          toast.error(t('cityNotFound', { city: opt.name }))
          return
        }
        setManual(center, points.length >= 3 ? { city: opt.name, border: points } : { city: opt.name })
        history.add(opt.name)
        onClose()
      } finally {
        setBusy(null)
      }
    },
    [locale, cityCenter, setManual, onClose, t, history],
  )

  if (!open && !picker) return null

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[1200]" data-testid="where-panel">
          <button type="button" aria-label={t('close')} className="absolute inset-0 h-full w-full cursor-default bg-black/40" onClick={onClose} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('title')}
            className="absolute inset-x-0 top-0 mx-auto max-h-[100dvh] w-full overflow-y-auto bg-[var(--card)] p-4 shadow-2xl sm:top-24 sm:max-h-[calc(100dvh-8rem)] sm:w-[min(640px,calc(100vw-2rem))] sm:rounded-2xl sm:p-5"
          >
            <div className="flex items-center gap-2">
              <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/25">
                <Search className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
                {current && !query && (
                  <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-[var(--accent-subtle)] px-2 text-[13px] font-semibold text-[var(--accent-text)]">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {current}
                  </span>
                )}
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('searchCity')}
                  aria-label={t('searchCity')}
                  className="h-full min-w-0 flex-1 bg-transparent text-sm text-[var(--fg)] outline-none placeholder:text-[var(--fg-muted)]"
                  data-testid="where-input"
                />
                {query && (
                  <button type="button" onClick={() => setQuery('')} aria-label={t('clear')} className="text-[var(--fg-muted)] hover:text-[var(--fg)]">
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </label>
              <button type="button" onClick={onClose} className="h-10 shrink-0 rounded-xl px-3 text-sm font-medium text-[var(--fg-muted)] hover:bg-[var(--card-hover)] sm:hidden">
                {t('close')}
              </button>
            </div>

            {needle ? (
              <ul className="mt-3 divide-y divide-[var(--border)]" role="listbox" aria-label={t('results')}>
                {matches.length === 0 && (
                  <li className="py-6 text-center text-sm text-[var(--fg-muted)]">{debounced !== query.trim() ? t('searching') : t('noCity')}</li>
                )}
                {matches.map((m) => (
                  <li key={`${m.name}|${m.hint ?? ''}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      disabled={!!busy}
                      onClick={() => void choose(m)}
                      className="flex w-full items-center gap-3 px-1 py-3 text-start hover:bg-[var(--card-hover)]"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--card-hover)] text-[var(--fg-muted)]">
                        {busy === m.name ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <MapPin className="h-4 w-4" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-[var(--fg)]">{m.name}</span>
                        {m.hint && <span className="block truncate text-xs text-[var(--fg-muted)]">{m.hint}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <>
                {recent.length > 0 && (
                  <section className="mt-5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-medium text-[var(--fg-muted)]">{t('recent')}</h3>
                      <button
                        type="button"
                        onClick={history.clear}
                        className="rounded-lg px-2 py-1 text-xs font-medium text-[var(--fg-muted)] hover:text-[var(--danger-text)]"
                        data-testid="where-clear-recent"
                      >
                        {t('clearRecent')}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {recent.map((n) => (
                        <span
                          key={n}
                          className="inline-flex h-10 items-center rounded-xl border border-[var(--border)] text-sm font-medium text-[var(--fg)]"
                        >
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => void choose({ name: n })}
                            className="inline-flex h-full items-center gap-2 rounded-s-xl ps-3 pe-1 hover:bg-[var(--card-hover)]"
                          >
                            {busy === n ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Clock className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />}
                            {n}
                          </button>
                          <button
                            type="button"
                            onClick={() => history.remove(n)}
                            aria-label={t('removeRecent', { city: n })}
                            className="grid h-full w-8 place-items-center rounded-e-xl text-[var(--fg-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--danger-text)]"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </section>
                )}
                <section className="mt-5">
                  <h3 className="mb-2 text-xs font-medium text-[var(--fg-muted)]">{t('popular')}</h3>
                  <div className="flex flex-wrap gap-2">
                    {popular.map((n) => (
                      <button
                        key={n}
                        type="button"
                        disabled={!!busy}
                        onClick={() => void choose({ name: n })}
                        className={cn(
                          'inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[13px] font-medium transition-colors',
                          current === n
                            ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                            : 'border-[var(--border)] text-[var(--fg)] hover:bg-[var(--card-hover)]',
                        )}
                      >
                        {busy === n && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                        {n}
                      </button>
                    ))}
                  </div>
                </section>
                <div className="mt-4 divide-y divide-[var(--border)] border-t border-[var(--border)]">
                  {[
                    { id: 'device', icon: Crosshair, title: t('nearMe'), sub: t('nearMeHint'), run: () => { setPicker('device'); onClose() } },
                    { id: 'map', icon: MapPin, title: t('onMap'), sub: t('onMapHint'), run: () => { setPicker('map'); onClose() } },
                    { id: 'all', icon: Globe2, title: t('everywhere'), sub: t('everywhereHint'), run: () => { onEverywhere(); onClose() } },
                  ].map((row) => (
                    <button key={row.id} type="button" onClick={row.run} className="flex w-full items-center gap-3 py-3 text-start hover:bg-[var(--card-hover)]" data-testid={`where-${row.id}`}>
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-subtle)] text-[var(--accent-text)]">
                        <row.icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-[var(--fg)]">{row.title}</span>
                        <span className="block text-xs text-[var(--fg-muted)]">{row.sub}</span>
                      </span>
                      <ChevronLeft className="h-4 w-4 text-[var(--fg-muted)] rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <LocationPickerModal open={picker !== null} onClose={() => setPicker(null)} loc={loc} autoLocate={picker === 'device'} />
    </>
  )
}
