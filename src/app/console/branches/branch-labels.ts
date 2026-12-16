'use client'

/** Names of a branch's stored values in the reader's language. */
import { useLocale, useTranslations } from 'next-intl'
import { cityName, findCity } from '@/data/cities'
import { countryCodeOf } from '@/components/address/CitySelect'

function displayName(locale: string, type: 'currency' | 'language' | 'region', code: string): string {
  try {
    return new Intl.DisplayNames([locale], { type }).of(code) ?? code
  } catch {
    return code
  }
}

export function useBranchLabels() {
  const t = useTranslations('console.branchEdit.names')
  const locale = useLocale()
  /** A value this app has no name for (written by hand, or new on the server) shows as it is. */
  const name = (group: string, key: string) => {
    const id = `${group}.${key.toLowerCase().replace(/\s+/g, '-')}`
    return t.has(id) ? t(id) : key
  }
  return {
    orderType: (key: string) => name('orderTypes', key),
    payment: (key: string) => name('payments', key),
    deliveryOption: (key: string) => name('delivery', key),
    feature: (value: string) => name('features', value),
    language: (code: string) => displayName(locale, 'language', code),
    // Toman is not an ISO currency.
    currency: (code: string) => (code === 'IRT' ? t('toman') : displayName(locale, 'currency', code)),
    country: (value: string) => {
      const code = countryCodeOf(value)
      return code ? displayName(locale, 'region', code) : value
    },
    city: (country: string, value: string) => {
      const city = findCity(countryCodeOf(country), value)
      return city ? cityName(city, locale) : value
    },
  }
}
