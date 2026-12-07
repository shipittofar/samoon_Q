/**
 * "Does this place take reservations?" — one rule for the whole public site.
 *
 * The only source of truth is the branch's own reservation switch
 * (Branch.reservations_enabled → `reservationsEnabled`), the same switch the
 * backend checks before it accepts a booking. Never the tenant's
 * `featureFlags['reservations.enabled']` (seeded from the business type), the
 * business type / vertical, the number of tables, or a hard-coded list.
 *
 * A business "takes reservations" when at least one of its public branches
 * has the switch on; a missing value means off.
 */

/* No imports: src/types/marketplace.ts uses this too. */

export function branchTakesReservations(
  branch: { reservationsEnabled?: boolean | null } | null | undefined,
): boolean {
  return branch?.reservationsEnabled === true
}

export function anyBranchTakesReservations(
  branches: readonly ({ reservationsEnabled?: boolean | null } | null | undefined)[] | null | undefined,
): boolean {
  return (branches ?? []).some(branchTakesReservations)
}

/**
 * Where a business-level "Reserve" link should go: the primary branch when it
 * takes reservations, otherwise the first branch that does; undefined = none.
 */
export function pickReservationBranch<B extends { slug?: string; reservationsEnabled?: boolean | null }>(
  branches: readonly B[] | null | undefined,
  primarySlug?: string | null,
): B | undefined {
  const bookable = (branches ?? []).filter((b) => branchTakesReservations(b) && !!b.slug)
  return bookable.find((b) => b.slug === primarySlug) ?? bookable[0]
}
