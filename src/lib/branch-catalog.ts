/** The offered values plus those a branch already has that are not offered (any more). */
export function mergeCatalogOptions(canonical: readonly string[], current: string[]): string[] {
  const extra = current.filter((value) => !canonical.includes(value))
  return extra.length ? [...canonical, ...extra] : [...canonical]
}
