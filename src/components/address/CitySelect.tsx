'use client'

/**
 * City and time zone pickers for a branch: picked from a list, never typed.
 *
 * CitySelect lists the cities of the chosen country (data/cities.ts) and
 * hands back the city with its time zone, so choosing "Dubai" also sets the
 * branch to Dubai's clock. It saves the name in the console's language. A
 * value saved before (or filled from the map) stays selectable as it is.
 */
import { useMemo } from 'react'
import { useLocale } from 'next-intl'
import { COUNTRIES } from '@/data/countries'
import { CITIES, cityName, findCity, type City } from '@/data/cities'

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
}: {
  id?: string
  /** The country as the form stores it (English name or ISO code). */
  country: string
  value: string
  onChange: (name: string, city: City | null) => void
  className?: string
  required?: boolean
}) {
  const locale = useLocale()
  const code = countryCodeOf(country)
  const cities = useMemo(() => {
    const list = code ? CITIES[code] ?? [] : []
    return [...list].sort((a, b) => cityName(a, locale).localeCompare(cityName(b, locale), locale))
  }, [code, locale])
  const current = findCity(code, value)

  // A country with no city list yet: its name is written in.
  if (code && !CITIES[code]) {
    return <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value, null)} required={required} maxLength={100} className={className} />
  }

  return (
    <select
      id={id}
      value={current ? cityName(current, locale) : value}
      onChange={(e) => {
        const city = cities.find((c) => cityName(c, locale) === e.target.value) ?? null
        onChange(e.target.value, city)
      }}
      required={required}
      disabled={!code && !value}
      className={className}
    >
      <option value="" disabled>—</option>
      {value && !current && <option value={value}>{value}</option>}
      {cities.map((c) => <option key={c.en} value={cityName(c, locale)}>{cityName(c, locale)}</option>)}
    </select>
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
  const zones = useMemo(() => {
    const list = new Set(allZones())
    Object.values(CITIES).flat().forEach((c) => list.add(c.zone))
    return [...list].sort()
  }, [])
  const shown = value && value !== 'UTC' ? value : ''

  return (
    <select id={id} dir="ltr" value={shown} onChange={(e) => onChange(e.target.value)} className={className}>
      <option value="">—</option>
      {shown && !zones.includes(shown) && <option value={shown}>{shown}</option>}
      {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
    </select>
  )
}
