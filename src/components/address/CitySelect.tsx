'use client'

/**
 * Province, city and time zone pickers: chosen from a list with a search box, never typed.
 *
 * Every province and city of every country comes from the backend
 * (services/geo.service, GeoNames data), names in the viewer's language.
 * CitySelect hands back the city with its id, province and time zone, so
 * choosing "Dubai" also sets a branch to Dubai's clock. Forms store the id
 * and the city's canonical name, so the same city is never saved once in
 * Persian and once in English. A value saved earlier stays shown.
 */
import { useCallback, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import { SearchSelect, type SearchOption } from '@/components/ui/SearchSelect'
import { COUNTRIES } from '@/data/countries'
import { CITIES } from '@/data/cities'
import { geoService, type GeoCity, type GeoProvince } from '@/services/geo.service'

export type { GeoCity, GeoProvince }

/** ISO code for a country stored by its English name (or already a code). */
export function countryCodeOf(country: string | null | undefined): string | null {
  const v = country?.trim()
  if (!v) return null
  return COUNTRIES.find((c) => c.name.toLowerCase() === v.toLowerCase() || c.code === v.toUpperCase())?.code ?? null
}

/** Place lists hardly ever change. */
const GEO_STALE_MS = 24 * 60 * 60 * 1000
/** Cities listed before anything is typed (the largest first); typing searches all of them. */
const COUNTRY_LIST_LIMIT = 200
const PROVINCE_LIST_LIMIT = 500

export function useProvinces(countryCode: string | null) {
  const locale = useLocale()
  return useQuery({
    queryKey: ['geo-provinces', countryCode, locale],
    queryFn: () => geoService.provinces(countryCode ?? ''),
    enabled: !!countryCode,
    staleTime: GEO_STALE_MS,
    gcTime: GEO_STALE_MS,
  })
}

function useCityList(countryCode: string | null, province: string | undefined) {
  const locale = useLocale()
  return useQuery({
    queryKey: ['geo-cities', countryCode, province ?? '', locale],
    queryFn: () =>
      geoService.cities(
        { country: countryCode ?? '', province, limit: province ? PROVINCE_LIST_LIMIT : COUNTRY_LIST_LIMIT },
        locale,
      ),
    enabled: !!countryCode,
    staleTime: GEO_STALE_MS,
    gcTime: GEO_STALE_MS,
  })
}

const cityKey = (c: GeoCity) => (c.id != null ? String(c.id) : `name:${c.canonical}`)

function cityOption(c: GeoCity, withProvince: boolean): SearchOption {
  return { value: cityKey(c), label: c.name, hint: withProvince ? c.provinceName || undefined : undefined, terms: [c.canonical] }
}

export function ProvinceSelect({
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
  country: string
  /** The province as stored (its canonical name, or its code). */
  value: string
  onChange: (province: GeoProvince | null) => void
  className?: string
  required?: boolean
  disabled?: boolean
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}) {
  const t = useTranslations('searchSelect')
  const code = countryCodeOf(country)
  const { data: provinces = [] } = useProvinces(code)
  const options = useMemo<SearchOption[]>(
    () => provinces.map((p) => ({ value: p.code, label: p.name, terms: [p.canonical] })),
    [provinces],
  )
  const current = provinces.find((p) => p.code === value || p.canonical === value || p.name === value)

  return (
    <SearchSelect
      id={id}
      value={current?.code ?? value}
      valueLabel={value}
      options={options}
      onChange={(picked) => onChange(provinces.find((p) => p.code === picked) ?? null)}
      searchPlaceholder={t('searchProvince')}
      placeholder={code ? t('chooseProvince') : t('chooseCountryFirst')}
      required={required}
      disabled={disabled || !code}
      className={className}
      aria-describedby={describedBy}
      aria-invalid={invalid}
    />
  )
}

export function CitySelect({
  id,
  country,
  province,
  value,
  cityId,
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
  /** A province code: only its cities are listed. */
  province?: string
  /** The city as stored (shown until the list has it). */
  value: string
  cityId?: number | null
  /** `name` is the city's canonical name: what text fields store. */
  onChange: (name: string, city: GeoCity | null) => void
  className?: string
  required?: boolean
  disabled?: boolean
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}) {
  const locale = useLocale()
  const t = useTranslations('searchSelect')
  const code = countryCodeOf(country)
  const { data: listed = [] } = useCityList(code, province || undefined)
  const { data: saved = [] } = useQuery({
    queryKey: ['geo-city', cityId, locale],
    queryFn: () => geoService.citiesByIds([cityId as number]),
    enabled: !!cityId && !listed.some((c) => c.id === cityId),
    staleTime: GEO_STALE_MS,
  })
  const known = useMemo(() => {
    const all = new Map<string, GeoCity>()
    for (const c of [...listed, ...saved]) all.set(cityKey(c), c)
    return all
  }, [listed, saved])
  const options = useMemo<SearchOption[]>(() => listed.map((c) => cityOption(c, !province)), [listed, province])
  const found = useMemo(() => new Map<string, GeoCity>(), [])

  const loadMore = useCallback(
    async (query: string): Promise<SearchOption[]> => {
      const rows = await geoService.cities({ country: code ?? '', province, q: query, limit: 50 }, locale)
      rows.forEach((c) => found.set(cityKey(c), c))
      return rows.map((c) => cityOption(c, !province))
    },
    [code, province, locale, found],
  )

  // The saved city: by id, else by its name in any language.
  const current =
    (cityId != null ? known.get(String(cityId)) : undefined) ??
    [...known.values()].find((c) => c.canonical === value || c.name === value)

  return (
    <SearchSelect
      id={id}
      value={current ? cityKey(current) : value}
      valueLabel={current?.name ?? value}
      options={options}
      onChange={(key) => {
        const city = known.get(key) ?? found.get(key) ?? null
        onChange(city?.canonical ?? '', city)
      }}
      loadMore={code ? loadMore : undefined}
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
