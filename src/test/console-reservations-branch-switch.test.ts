/**
 * Console reservations follow each branch's own switch, like the public site:
 * the menu item shows when any branch takes reservations (any business type),
 * and reservation permissions are not gated by the tenant flag
 * `reservations.enabled` (seeded from the business type).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { applyReservationNav } from '@/lib/console-reservation-nav'
import { getAdminNavForBusinessTypes, RESERVATIONS_NAV_ITEM } from '@/modules/registry'
import { hasPermission } from '@/services/permission.service'
import { useRbacStore, useTenantStore } from '@/stores'
import { usePermissionStore } from '@/stores/permission-store'
import { usePermission } from '@/hooks'

const HREF = RESERVATIONS_NAV_ITEM.href
const hrefs = (nav: { href: string }[]) => nav.map((i) => i.href)

describe('applyReservationNav', () => {
  it('food truck: adds Reservations when a branch takes reservations', () => {
    const base = getAdminNavForBusinessTypes(['food_truck'])
    expect(hrefs(base)).not.toContain(HREF)
    const nav = applyReservationNav(base, true)
    expect(hrefs(nav).filter((h) => h === HREF)).toHaveLength(1)
    expect(nav.find((i) => i.href === HREF)?.permissionKey).toBe('reservations.view')
    expect(nav.find((i) => i.href === HREF)?.featureFlagKey).toBeUndefined()
  })

  it('restaurant: removes Reservations when no branch takes reservations', () => {
    const base = getAdminNavForBusinessTypes(['restaurant'])
    expect(hrefs(base)).toContain(HREF)
    expect(hrefs(applyReservationNav(base, false))).not.toContain(HREF)
  })

  it('keeps the item where the module put it', () => {
    const base = getAdminNavForBusinessTypes(['restaurant'])
    expect(hrefs(applyReservationNav(base, true))).toEqual(hrefs(base))
  })
})

describe('reservation permissions ignore the tenant flag', () => {
  it('permission service', () => {
    expect(hasPermission('owner', 'reservations.manage', { featureFlags: { 'reservations.enabled': false } })).toBe(true)
    expect(hasPermission('owner', 'loyalty.manage', { featureFlags: { 'loyalty.enabled': false } })).toBe(false)
  })

  describe('usePermission', () => {
    const TENANT = 'tenant-truck'
    beforeEach(() => {
      vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
      useRbacStore.getState()._resetStore()
      useTenantStore.setState({
        tenant: { id: TENANT, slug: 'truck', businessTypes: ['food_truck'] } as never,
        tenantState: 'resolved',
        rbacInitialized: true,
        featureFlagsInitialized: true,
        featureFlags: { 'reservations.enabled': false, 'loyalty.enabled': false },
      } as never)
      usePermissionStore.getState().clearPermissions()
      act(() => {
        useRbacStore.getState().setSessionMemberships(
          [{ tenantId: TENANT, tenantSlug: 'truck', roles: ['owner'], branchAccess: { scope: 'all' } }],
          { tenantId: TENANT },
        )
        useRbacStore.getState().setCurrentTenantSession(TENANT, ['owner'], [], { scope: 'all' })
        usePermissionStore.getState().setPermissions(['reservations.view', 'reservations.manage', 'loyalty.view'], TENANT)
      })
    })

    it('grants reservations with the flag off, still gates other flagged resources', () => {
      expect(renderHook(() => usePermission('reservations.manage')).result.current).toBe(true)
      expect(renderHook(() => usePermission('loyalty.view')).result.current).toBe(false)
    })
  })
})
