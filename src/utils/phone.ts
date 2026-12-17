/** Persian (۰-۹) and Arabic (٠-٩) digits as 0-9. */
export function latinDigits(text: string): string {
  return text
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
}

/**
 * The `tel:` address that dials a number as it was typed ("(021) 88-00",
 * "+98 912…", "۰۹۱۲…"), or null when it cannot be dialled: empty, masked
 * ("+98 ••• 12") or too short.
 */
export function telHref(phone: string | null | undefined): string | null {
  const text = latinDigits((phone ?? '').trim())
  if (!text || /[*•]/.test(text)) return null
  const digits = text.replace(/\D/g, '')
  if (digits.length < 3) return null
  // An Iranian number saved without its "+" (98912…) only dials with it.
  const plus = text.startsWith('+') || /^98\d{10}$/.test(digits)
  return `tel:${plus ? '+' : ''}${digits}`
}
