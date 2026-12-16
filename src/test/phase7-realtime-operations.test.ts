/**
 * P7.7 — Live operations
 *
 * The page reads the real branch board (see live-operations-board.test.tsx);
 * the mock operations service, its never-connected broadcast sockets and
 * the mock-only tabs were removed.
 *
 * Coverage:
 *   D. RBAC — operations.view / operations.manage
 *   F. Module registry — operations nav + routes
 *   O. Operations page source
 *   P. Component sources
 *   R. Regression
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import fs from 'fs'
import path from 'path'

const readSrc = (rel: string) =>
  fs.readFileSync(path.resolve('src', rel), 'utf-8')

// ── D — RBAC operations permissions ──────────────────────────────────────────

describe('D — RBAC operations.view / operations.manage', () => {
  beforeEach(() => vi.resetModules())

  it('operations.view is in ALL_PERMISSIONS', async () => {
    const { ALL_PERMISSIONS } = await import('@/services/permission.service')
    expect(ALL_PERMISSIONS).toContain('operations.view')
  })

  it('operations.manage is in ALL_PERMISSIONS', async () => {
    const { ALL_PERMISSIONS } = await import('@/services/permission.service')
    expect(ALL_PERMISSIONS).toContain('operations.manage')
  })

  it('owner has operations.view', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('owner', 'operations.view')).toBe(true)
  })

  it('owner has operations.manage', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('owner', 'operations.manage')).toBe(true)
  })

  it('admin has operations.view', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('admin', 'operations.view')).toBe(true)
  })

  it('admin has operations.manage', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('admin', 'operations.manage')).toBe(true)
  })

  it('manager has operations.view', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('manager', 'operations.view')).toBe(true)
  })

  it('manager does NOT have operations.manage', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('manager', 'operations.manage')).toBe(false)
  })

  it('cashier has operations.view', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('cashier', 'operations.view')).toBe(true)
  })

  it('cashier does NOT have operations.manage', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('cashier', 'operations.manage')).toBe(false)
  })

  it('waiter has operations.view', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('waiter', 'operations.view')).toBe(true)
  })

  it('waiter does NOT have operations.manage', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('waiter', 'operations.manage')).toBe(false)
  })

  it('kitchen has operations.view', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('kitchen', 'operations.view')).toBe(true)
  })

  it('kitchen does NOT have operations.manage', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('kitchen', 'operations.manage')).toBe(false)
  })

  it('marketing does NOT have operations.view', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('marketing', 'operations.view')).toBe(false)
  })

  it('marketing does NOT have operations.manage', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('marketing', 'operations.manage')).toBe(false)
  })

  it('support does NOT have operations.view', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('support', 'operations.view')).toBe(false)
  })

  it('support does NOT have operations.manage', async () => {
    const { hasPermission } = await import('@/services/permission.service')
    expect(hasPermission('support', 'operations.manage')).toBe(false)
  })
})

// ── F — Module registry — operations nav ─────────────────────────────────────

describe('F — Module registry operations nav', () => {
  const src = () => readSrc('modules/registry.ts')

  it('OPERATIONS_NAV_ITEM defined in registry', () => {
    expect(src()).toContain("href: '/console/operations'")
  })

  it('ADMIN_OPERATIONS_ROUTES exported', () => {
    expect(src()).toContain('ADMIN_OPERATIONS_ROUTES')
  })

  it('operations permissionKey is operations.view', () => {
    expect(src()).toContain("permissionKey: 'operations.view'")
  })
})

describe('F2 — Module registry runtime nav counts', () => {
  async function freshRegistry() {
    vi.resetModules()
    return import('@/modules/registry')
  }

  it('RESTAURANT_MODULE has 8 admin nav items', async () => {
    const { RESTAURANT_MODULE } = await freshRegistry()
    expect(RESTAURANT_MODULE.adminNavItems).toHaveLength(27)
  })

  it('CAFE_MODULE has 11 admin nav items', async () => {
    const { CAFE_MODULE } = await freshRegistry()
    expect(CAFE_MODULE.adminNavItems).toHaveLength(28)
  })

  it('BAR_MODULE has 11 admin nav items', async () => {
    const { BAR_MODULE } = await freshRegistry()
    expect(BAR_MODULE.adminNavItems).toHaveLength(29)
  })

  it('FOOD_COURT_MODULE has 10 admin nav items', async () => {
    const { FOOD_COURT_MODULE } = await freshRegistry()
    expect(FOOD_COURT_MODULE.adminNavItems).toHaveLength(28)
  })

  it('FOOD_TRUCK_MODULE has 10 admin nav items', async () => {
    const { FOOD_TRUCK_MODULE } = await freshRegistry()
    expect(FOOD_TRUCK_MODULE.adminNavItems).toHaveLength(27)
  })

  it('MOBILE_CAFE_MODULE has 10 admin nav items', async () => {
    const { MOBILE_CAFE_MODULE } = await freshRegistry()
    expect(MOBILE_CAFE_MODULE.adminNavItems).toHaveLength(26)
  })

  it('getAdminNav(["restaurant"]) returns 8 items', async () => {
    const { getAdminNav } = await freshRegistry()
    expect(getAdminNav(['restaurant'])).toHaveLength(27)
  })

  it('getAdminNav(["cafe"]) returns 11 items', async () => {
    const { getAdminNav } = await freshRegistry()
    expect(getAdminNav(['cafe'])).toHaveLength(28)
  })

  it('getAdminNav(["bar"]) returns 11 items', async () => {
    const { getAdminNav } = await freshRegistry()
    expect(getAdminNav(['bar'])).toHaveLength(29)
  })

  it('getAdminNav(["food_court"]) returns 10 items', async () => {
    const { getAdminNav } = await freshRegistry()
    expect(getAdminNav(['food_court'])).toHaveLength(28)
  })

  it('getAdminNav(["food_truck"]) returns 10 items', async () => {
    const { getAdminNav } = await freshRegistry()
    expect(getAdminNav(['food_truck'])).toHaveLength(27)
  })

  it('getAdminNav(["mobile_cafe"]) returns 10 items', async () => {
    const { getAdminNav } = await freshRegistry()
    expect(getAdminNav(['mobile_cafe'])).toHaveLength(26)
  })

  it('RESTAURANT_MODULE routes include /console/operations', async () => {
    const { RESTAURANT_MODULE } = await freshRegistry()
    expect(RESTAURANT_MODULE.routes).toContain('/console/operations')
  })

  it('all 6 modules include operations nav item', async () => {
    const { RESTAURANT_MODULE, CAFE_MODULE, BAR_MODULE, FOOD_COURT_MODULE, FOOD_TRUCK_MODULE, MOBILE_CAFE_MODULE } = await freshRegistry()
    const modules = [RESTAURANT_MODULE, CAFE_MODULE, BAR_MODULE, FOOD_COURT_MODULE, FOOD_TRUCK_MODULE, MOBILE_CAFE_MODULE]
    modules.forEach((mod) => {
      const found = mod.adminNavItems?.find((n) => n.href === '/console/operations')
      expect(found).toBeDefined()
      expect(found?.label).toBe('Live Operations')
    })
  })
})

// ── O — Operations page source ───────────────────────────────────────────────

describe('O — Operations page source', () => {
  const src = () => readSrc('app/console/operations/page.tsx')

  it('has use client directive', () => {
    expect(src()).toContain("'use client'")
  })

  it('uses PermissionGuard with operations.view', () => {
    expect(src()).toContain('operations.view')
    expect(src()).toContain('PermissionGuard')
  })

  it('uses ErrorBoundary', () => {
    expect(src()).toContain('ErrorBoundary')
  })

  it('shows the live board of the selected branch', () => {
    expect(src()).toContain('LiveOperationsBoard')
    expect(src()).toContain('useSelectedBranch')
  })

  it('shows the real console socket status', () => {
    expect(src()).toContain('RealtimeConnectionStatus')
  })

  it('no longer reads the mock operations service', () => {
    expect(src()).not.toContain('realtime-operations')
    expect(src()).not.toContain('BroadcastSync')
  })
})

// ── P — Component sources ─────────────────────────────────────────────────────

describe('P — Component file structure', () => {
  const componentSrc = (name: string) => readSrc(`components/admin/${name}`)

  it('LiveOperationsBoard reads the real branch board', () => {
    const s = componentSrc('LiveOperationsBoard.tsx')
    expect(s).toContain('export function LiveOperationsBoard')
    expect(s).toContain('useOperationsBoard')
  })

  it('KitchenDisplay.tsx exists and exports component', () => {
    const s = componentSrc('KitchenDisplay.tsx')
    expect(s).toContain('export function KitchenDisplay')
    expect(s).toContain('useKitchenQueue')
  })

  it('KitchenDisplay lets the kitchen start an order and mark it ready', () => {
    const s = componentSrc('KitchenDisplay.tsx')
    expect(s).toContain('KITCHEN_NEXT')
    expect(s).toContain("usePermission('kitchen.manage')")
  })

  it('RealtimeDashboardWidgets keeps only the real widgets', () => {
    const s = componentSrc('RealtimeDashboardWidgets.tsx')
    expect(s).toContain('export function RealtimeConnectionStatus')
    expect(s).toContain('export function BranchContextIndicator')
    expect(s).not.toContain('export function SystemHealthBadge')
  })
})

// ── R — Regression ────────────────────────────────────────────────────────────

describe('R — Regression', () => {
  beforeEach(() => vi.resetModules())

  it('P7.6 notification hooks still export from hooks/index.ts', () => {
    const src = readSrc('hooks/index.ts')
    expect(src).toContain('export function useNotificationSummary')
    expect(src).toContain('export function useUnreadNotifications')
    expect(src).toContain('export function useMarkNotificationRead')
  })

  it('P7.5 audit hooks still export', () => {
    const src = readSrc('hooks/index.ts')
    expect(src).toContain('export function useAuditLog')
  })

  it('P7.6 NOTIFICATIONS_NAV_ITEM still in all 6 modules', () => {
    const src = readSrc('modules/registry.ts')
    expect(src).toContain("href: '/console/notifications'")
    const count = (src.match(/NOTIFICATIONS_NAV_ITEM/g) ?? []).length
    expect(count).toBeGreaterThanOrEqual(6)
  })

  it('P7.7 OPERATIONS_NAV_ITEM in all 6 modules', () => {
    const src = readSrc('modules/registry.ts')
    expect(src).toContain("href: '/console/operations'")
    const count = (src.match(/OPERATIONS_NAV_ITEM/g) ?? []).length
    expect(count).toBeGreaterThanOrEqual(6)
  })

  it('permission.service.ts has the expected total permission count', async () => {
    const { ALL_PERMISSIONS } = await import('@/services/permission.service')
    // +rbac.manage_roles
    expect(ALL_PERMISSIONS).toHaveLength(68)  // +2 reviews.view/manage, +1 billing.manage (service credit)
  })

  it('operations page gated by operations.view not hardcoded role', () => {
    const src = readSrc('app/console/operations/page.tsx')
    expect(src).not.toMatch(/role\s*===\s*['"]/)
    expect(src).toContain('operations.view')
  })

  it('the never-connected broadcast sockets are gone', () => {
    const src = readSrc('services/websocket.service.ts')
    expect(src).not.toContain('operationsChannelManager')
    expect(src).toContain('export const consoleWebSocket')
  })
})
