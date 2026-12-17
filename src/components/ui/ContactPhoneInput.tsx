'use client'

import { PhoneInput } from '@/components/ui/PhoneInput'
import { COUNTRIES, FALLBACK_COUNTRY_CODE } from '@/data/countries'
import { toInternational, withoutTrunkZero } from '@/lib/latin-input'

interface ContactPhoneInputProps {
  id: string
  label: string
  /** Saved number, with or without its country code. */
  value: string
  onChange: (phone: string) => void
  /** ISO code of the country the business or branch is in. */
  country?: string | null
  error?: string
  hint?: string
  required?: boolean
}

/**
 * Phone number of a business or branch: the country code is already there,
 * taken from where the business is, and only the rest is typed. A number of
 * another country keeps its own code, and the flag opens the country list.
 */
export function ContactPhoneInput({ country, value, onChange, ...props }: ContactPhoneInputProps) {
  const home =
    COUNTRIES.find((c) => c.code === country) ?? COUNTRIES.find((c) => c.code === FALLBACK_COUNTRY_CODE)!
  return (
    <PhoneInput
      // The country can arrive after the field (branches still loading).
      key={home.code}
      {...props}
      defaultCountry={home.code}
      value={toInternational(value, home.code, home.dialCode)}
      onChange={(_, meta) => {
        const national = withoutTrunkZero(meta.nationalNumber, meta.countryCode)
        onChange(national ? `${meta.dialCode}${national}` : '')
      }}
    />
  )
}
