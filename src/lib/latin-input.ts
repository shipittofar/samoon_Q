/** Cleaning of fields that are always written in Latin letters. */
import { latinDigits } from '@/utils/phone'

/** Only Latin letters, digits and signs; Persian digits become 0-9, the rest goes. */
export function latinText(text: string): string {
  return latinDigits(text).replace(/[^\x21-\x7e]/g, '')
}

// Their area codes keep the 0 after the country code.
const KEEPS_TRUNK_ZERO = new Set(['IT', 'SM', 'VA'])

/** National number as it follows the country code: "0912…" → "912…". */
export function withoutTrunkZero(national: string, countryCode: string): string {
  return KEEPS_TRUNK_ZERO.has(countryCode) ? national : national.replace(/^0+(?=\d)/, '')
}

/**
 * A saved phone number with its country code: "021 555" of a business in Iran
 * is "+9821555". Numbers that already have one keep it.
 */
export function toInternational(phone: string, countryCode: string, dialCode: string): string {
  const text = latinDigits(phone.trim())
  const digits = text.replace(/\D/g, '')
  if (!digits) return ''
  if (text.startsWith('+')) return `+${digits}`
  if (digits.startsWith('00')) return `+${digits.slice(2)}`
  const code = dialCode.replace(/\D/g, '')
  // Saved without its "+" (98912…).
  if (code === '98' && /^98\d{10}$/.test(digits)) return `+${digits}`
  return `+${code}${withoutTrunkZero(digits, countryCode)}`
}
