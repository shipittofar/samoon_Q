/**
 * Console "Reservations" menu item — shown when at least one branch of the
 * business has its own reservation switch on (lib/reservation-rule), for
 * every business type. The module registry used to decide by business type
 * (food truck / mobile cafe never) plus the tenant flag `reservations.enabled`.
 */
import type { NavItem } from '@/types'
import { RESERVATIONS_NAV_ITEM } from '@/modules/registry'

export function applyReservationNav(nav: readonly NavItem[], takesReservations: boolean): NavItem[] {
  const index = nav.findIndex((item) => item.href === RESERVATIONS_NAV_ITEM.href)
  const rest = nav.filter((item) => item.href !== RESERVATIONS_NAV_ITEM.href)
  if (!takesReservations) return rest

  // The branch switch replaces the tenant flag; the permission check stays.
  const { featureFlagKey: _flag, ...item } = RESERVATIONS_NAV_ITEM
  void _flag
  let at = index
  if (at < 0) {
    const lastOperations = rest.map((i) => i.group).lastIndexOf(RESERVATIONS_NAV_ITEM.group)
    at = lastOperations >= 0 ? lastOperations + 1 : rest.length
  }
  return [...rest.slice(0, at), item as NavItem, ...rest.slice(at)]
}
