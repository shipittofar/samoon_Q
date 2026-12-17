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
  // Its place among the other pages comes from lib/admin-nav-groups.
  const at = index < 0 ? rest.length : index
  return [...rest.slice(0, at), item as NavItem, ...rest.slice(at)]
}
