'use client'

/**
 * Country pickers — chosen from the list with a search box, never typed.
 *
 * CountrySelect saves the English country name by default (branches: the
 * backend turns it into Branch.country_code), or the ISO code with
 * `valueAs="code"`. A value saved earlier stays shown as it is.
 * CountryMultiSelect picks several (ISO codes, in order).
 */
import { useMemo } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { countryCodeOf } from '@/components/address/CitySelect'
import { MultiSearchSelect, SearchSelect, type SearchOption } from '@/components/ui/SearchSelect'
import { COUNTRIES, PINNED_COUNTRY_CODES, getFlagEmoji } from '@/data/countries'

/** Every country as an option: name in the viewer's language, English name and code also find it. */
export function useCountryOptions(valueAs: 'name' | 'code' = 'name', pinned: readonly string[] = PINNED_COUNTRY_CODES): SearchOption[] {
  const locale = useLocale()
  const t = useTranslations('searchSelect')
  return useMemo(() => {
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames([locale], { type: 'region' })
    } catch {
      names = null
    }
    const all = COUNTRIES.map((c) => {
      const local = names?.of(c.code) ?? c.name
      return {
        value: valueAs === 'code' ? c.code : c.name,
        label: local,
        icon: getFlagEmoji(c.code),
        terms: [c.name, c.code, c.dialCode],
        code: c.code,
      }
    })
    const top = pinned.map((code) => all.find((o) => o.code === code)).filter((o): o is (typeof all)[number] => !!o)
    const rest = all.filter((o) => !pinned.includes(o.code)).sort((a, b) => a.label.localeCompare(b.label, locale))
    const strip = ({ code: _code, ...o }: (typeof all)[number], group: string) => ({ ...o, group })
    return [...top.map((o) => strip(o, t('pinned'))), ...rest.map((o) => strip(o, t('allCountries')))]
  }, [locale, valueAs, pinned, t])
}

export function CountrySelect({
  id,
  value,
  onChange,
  className,
  required,
  valueAs = 'name',
  disabled,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  className?: string
  required?: boolean
  valueAs?: 'name' | 'code'
  disabled?: boolean
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}) {
  const t = useTranslations('searchSelect')
  const options = useCountryOptions(valueAs)
  // Stored by name or by ISO code: both show the same country.
  const code = countryCodeOf(value)
  const country = COUNTRIES.find((c) => c.code === code)
  const current = country ? (valueAs === 'code' ? country.code : country.name) : value

  return (
    <SearchSelect
      id={id}
      value={current}
      options={options}
      onChange={(v) => onChange(v)}
      searchPlaceholder={t('searchCountry')}
      placeholder={t('chooseCountry')}
      required={required}
      disabled={disabled}
      className={className}
      aria-describedby={describedBy}
      aria-invalid={invalid}
    />
  )
}

export function CountryMultiSelect({
  id,
  value,
  onChange,
  addLabel,
  emptyLabel,
  disabled,
  'aria-label': ariaLabel,
}: {
  id?: string
  /** ISO codes. */
  value: string[]
  onChange: (codes: string[]) => void
  addLabel?: string
  emptyLabel?: string
  disabled?: boolean
  'aria-label'?: string
}) {
  const t = useTranslations('searchSelect')
  const options = useCountryOptions('code', [])
  return (
    <MultiSearchSelect
      id={id}
      value={value.map((v) => v.toUpperCase())}
      options={options}
      onChange={onChange}
      addLabel={addLabel ?? t('addCountry')}
      emptyLabel={emptyLabel}
      searchPlaceholder={t('searchCountry')}
      disabled={disabled}
      aria-label={ariaLabel}
    />
  )
}
