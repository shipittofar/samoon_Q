/**
 * The parts of a business an owner switches on and off. Each one is a feature
 * flag that menus, pages or permissions really read; reservations are switched
 * per branch, and parked features are left out.
 */
import { isFeatureLocked } from '@/config/locked-features'
import { getAdminNavForBusinessTypes } from '@/modules/registry'
import { featureFlagsService } from '@/services/feature-flags.service'
import type { Tenant } from '@/types'

export const BUSINESS_MODULES = [
  { key: 'menu', flag: 'menu.enabled' },
  { key: 'ordering', flag: 'ordering.enabled' },
  { key: 'reviews', flag: 'reviews.enabled' },
  { key: 'loyalty', flag: 'loyalty.enabled' },
  { key: 'analytics', flag: 'analytics.enabled' },
  { key: 'operations', flag: 'operations.enabled' },
  { key: 'notifications', flag: 'notifications.enabled' },
  { key: 'staff', flag: 'admin.staff.enabled' },
  { key: 'branches', flag: 'admin.branches.enabled' },
  { key: 'audit', flag: 'admin.audit.enabled' },
] as const

export type BusinessModuleKey = (typeof BUSINESS_MODULES)[number]['key']
export type BusinessModuleState = Record<BusinessModuleKey, boolean>

/** Core console pages: offered only to bring back one that was switched off. */
const CORE_FLAG = /^admin\./

/** Customer pages show these two only when the flag is really true. */
const NEEDS_TRUE: readonly BusinessModuleKey[] = ['menu', 'ordering']

/** For the rest, a flag nobody set counts as on; only an explicit false hides. */
export function modulesFromTenant(tenant: Tenant): BusinessModuleState {
  const flags = featureFlagsService.resolve(tenant)
  return Object.fromEntries(BUSINESS_MODULES.map(({ key, flag }) => [key, NEEDS_TRUE.includes(key) ? flags[flag] === true : flags[flag] !== false])) as BusinessModuleState
}

/** Only sections this kind of business has in its console. */
export function offeredModules(tenant: Tenant, saved: BusinessModuleState) {
  const navFlags = new Set(getAdminNavForBusinessTypes(tenant.businessTypes ?? []).map((item) => item.featureFlagKey))
  return BUSINESS_MODULES.filter(({ key, flag }) => {
    // The loyalty page sends owners here from every kind of business.
    if (key === 'loyalty') return !isFeatureLocked('loyalty')
    return navFlags.has(flag) && (!CORE_FLAG.test(flag) || !saved[key])
  })
}

/**
 * Whole `featureFlags` value for a settings patch (the server replaces the key
 * as a block), or undefined when nothing changed.
 */
export function featureFlagsPatch(
  tenant: Tenant,
  saved: BusinessModuleState,
  next: BusinessModuleState,
): Record<string, boolean> | undefined {
  const changes = BUSINESS_MODULES.filter(({ key }) => saved[key] !== next[key])
  if (changes.length === 0) return undefined
  return {
    ...(tenant.settings?.featureFlags ?? {}),
    ...Object.fromEntries(changes.map(({ key, flag }) => [flag, next[key]])),
  }
}
