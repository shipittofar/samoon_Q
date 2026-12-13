/**
 * Left-to-right islands for text that mixes languages.
 *
 * Phone numbers, emails, URLs, slugs and codes (order numbers, confirmation
 * codes, IBANs, postal codes) always read left to right. Dropped into Persian
 * or Arabic text without isolation the bidi algorithm reorders them:
 * "+98 912 345 6789" shows as "6789 345 912 98+", "#3847" as "3847#".
 *
 * In JSX use <Ltr> from '@/components/ui'. For plain strings — t() message
 * values, aria-labels, titles, option labels — use ltr(): it wraps the value
 * in the Unicode isolate marks LRI … PDI, which screen readers ignore and
 * which change nothing on an English page.
 */
const LRI = '⁦'
const PDI = '⁩'

export function ltr(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  return `${LRI}${value}${PDI}`
}

/** Drops the isolate marks again, e.g. before comparing or copying text. */
export function stripBidi(text: string): string {
  return text.replace(/[⁦-⁩]/g, '')
}
