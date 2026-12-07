/**
 * Public site header: the "Reservations" item follows the branch's own
 * reservation switch (lib/reservation-rule). The module registry lists it by
 * business type (and gates it by the tenant flag `reservations.enabled`); that
 * no longer decides.
 */
import type { NavItem } from '@/types'

export const RESERVATION_HREF = '/reservation'

export function withReservationNavItem(items: readonly NavItem[], show: boolean): NavItem[] {
  const index = items.findIndex((i) => i.href === RESERVATION_HREF)
  const moduleItem = index >= 0 ? items[index] : undefined
  const rest = items.filter((i) => i.href !== RESERVATION_HREF)
  if (!show) return rest
  const item: NavItem = { href: RESERVATION_HREF, label: moduleItem?.label ?? 'Reservations' }
  const at = index >= 0 ? index : Math.min(1, rest.length)
  return [...rest.slice(0, at), item, ...rest.slice(at)]
}
