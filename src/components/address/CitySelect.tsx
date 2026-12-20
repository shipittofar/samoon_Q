'use client'

/**
 * City and time zone pickers: chosen from a list with a search box, never typed.
 *
 * CitySelect lists the cities of the chosen country (data/cities.ts) and
 * hands back the city with its time zone, so choosing "Dubai" also sets a
 * branch to Dubai's clock. A city that is not in the list is found by
 * searching: the map server's places in that country are offered too. It
 * saves the name in the viewer's language. A value saved earlier stays shown.
 */
import { useCallback, useMemo } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { SearchSelect, type SearchOption } from '@/components/ui/SearchSelect'
import { COUNTRIES } from '@/data/countries'
import { CITIES, cityName, findCity, type City } from '@/data/cities'
import { cityBoundaryService } from '@/services/city-boundary.service'

/** ISO code for a country stored by its English name (or already a code). */
export function countryCodeOf(country: string | null | undefined): string | null {
  const v = country?.trim()
  if (!v) return null
  return COUNTRIES.find((c) => c.name.toLowerCase() === v.toLowerCase() || c.code === v.toUpperCase())?.code ?? null
}

export function CitySelect({
  id,
  country,
  value,
  onChange,
  className,
  required,
  disabled,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: {
  id?: string
  /** The country as the form stores it (English name or ISO code). */
  country: string
  value: string
  onChange: (name: string, city: City | null) => void
  className?: string
  required?: boolean
  disabled?: boolean
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}) {
  const locale = useLocale()
  const t = useTranslations('searchSelect')
  const code = countryCodeOf(country)
  const cities = useMemo(() => {
    const list = code ? CITIES[code] ?? [] : []
    return [...list].sort((a, b) => cityName(a, locale).localeCompare(cityName(b, locale), locale))
  }, [code, locale])
  const options = useMemo<SearchOption[]>(
    () => cities.map((c) => ({ value: cityName(c, locale), label: cityName(c, locale), terms: [c.fa, c.en] })),
    [cities, locale],
  )
  const current = findCity(code, value)
  const loadMore = useCallback(
    async (query: string): Promise<SearchOption[]> => {
      const found = await cityBoundaryService.search(query, locale, code)
      return found.map((p) => ({ value: p.name, label: p.name, hint: p.displayName }))
    },
    [locale, code],
  )

  return (
    <SearchSelect
      id={id}
      value={current ? cityName(current, locale) : value}
      options={options}
      onChange={(name) => onChange(name, cities.find((c) => cityName(c, locale) === name) ?? null)}
      loadMore={code ? loadMore : undefined}
      loadMoreGroup={t('fromMap')}
      searchPlaceholder={t('searchCity')}
      placeholder={code ? t('chooseCity') : t('chooseCountryFirst')}
      required={required}
      disabled={disabled || (!code && !value)}
      className={className}
      aria-describedby={describedBy}
      aria-invalid={invalid}
    />
  )
}

/** Every IANA zone the runtime knows, for a branch whose city is not listed. */
function allZones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []
  } catch {
    return []
  }
}

export function TimeZoneSelect({
  id,
  value,
  onChange,
  className,
}: {
  id?: string
  value: string
  onChange: (zone: string) => void
  className?: string
}) {
  const t = useTranslations('searchSelect')
  const options = useMemo<SearchOption[]>(() => {
    const list = new Set(allZones())
    Object.values(CITIES).flat().forEach((c) => list.add(c.zone))
    return [...list].sort().map((z) => ({ value: z, label: z.replace(/_/g, ' ') }))
  }, [])
  const shown = value && value !== 'UTC' ? value : ''

  return (
    <div dir="ltr">
      <SearchSelect
        id={id}
        value={shown}
        options={options}
        onChange={(zone) => onChange(zone)}
        searchPlaceholder={t('searchZone')}
        className={className}
      />
    </div>
  )
}
