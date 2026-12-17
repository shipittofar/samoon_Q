/** "Street, city" with the comma of the script it is written in; the city is
 *  not said twice. Show it in a <bdi>: a Latin address on a Persian page. */
export function fullAddress(address: string | undefined, city: string | undefined): string {
  const street = address?.trim() ?? ''
  const town = city?.trim() ?? ''
  if (!street || !town || street.includes(town)) return street || town
  return `${street}${/[\u0600-\u06ff]/.test(street) ? '، ' : ', '}${town}`
}
