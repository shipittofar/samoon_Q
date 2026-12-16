'use client'

/**
 * Country picker for a branch. Saves the English country name (the backend
 * turns it into an ISO code, Branch.country_code, which decides e.g. which AI
 * providers may serve the branch). A value typed before — or filled from the
 * map in another language — stays selectable as it is.
 */
import { useMemo } from 'react'
import { useLocale } from 'next-intl'
import { countryCodeOf } from '@/components/address/CitySelect'
import { COUNTRIES, PINNED_COUNTRY_CODES, getFlagEmoji } from '@/data/countries'

export function CountrySelect({
  id,
  value,
  onChange,
  className,
  required,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  className?: string
  required?: boolean
}) {
  const locale = useLocale()
  const options = useMemo(() => {
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames([locale], { type: 'region' })
    } catch {
      names = null
    }
    const label = (code: string, english: string) => `${getFlagEmoji(code)} ${names?.of(code) ?? english}`
    const all = COUNTRIES.map((c) => ({ code: c.code, value: c.name, label: label(c.code, c.name) }))
    const pinned = PINNED_COUNTRY_CODES.map((code) => all.find((o) => o.code === code)).filter(Boolean) as typeof all
    const rest = all.filter((o) => !PINNED_COUNTRY_CODES.includes(o.code)).sort((a, b) => a.label.localeCompare(b.label, locale))
    return { pinned, rest }
  }, [locale])
  // Stored by name or by ISO code: both select the same country.
  const code = countryCodeOf(value)
  const current = COUNTRIES.find((c) => c.code === code)?.name ?? value

  return (
    <select id={id} value={current} onChange={(e) => onChange(e.target.value)} required={required} className={className}>
      <option value="" disabled>—</option>
      {value && !code && <option value={value}>{value}</option>}
      {options.pinned.map((o) => <option key={`p-${o.code}`} value={o.value}>{o.label}</option>)}
      <option disabled>──────────</option>
      {options.rest.map((o) => <option key={o.code} value={o.value}>{o.label}</option>)}
    </select>
  )
}
