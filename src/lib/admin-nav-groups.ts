/**
 * Families of the console side menu. This is the one place that says which
 * pages belong together and in what order, for every business type.
 */
import type { NavItem } from '@/types'

export const ADMIN_NAV_GROUPS = [
  {
    key: 'daily',
    icon: 'ClipboardList',
    hrefs: [
      '/console/orders',
      '/console/kitchen',
      '/console/operations',
      '/console/appointments',
      '/console/reservations',
      '/console/food-court/seating',
    ],
  },
  {
    key: 'menu',
    icon: 'UtensilsCrossed',
    hrefs: ['/console/menu', '/console/categories', '/console/tags', '/console/extras'],
  },
  {
    key: 'customers',
    icon: 'Heart',
    hrefs: [
      '/console/customers',
      '/console/reviews',
      '/console/loyalty',
      '/console/cafe/loyalty',
      '/console/mobile-cafe/loyalty',
      '/console/promotions',
      '/console/cafe/happy-hour',
      '/console/bar/happy-hour',
      '/console/bar/events',
    ],
  },
  {
    key: 'business',
    icon: 'Store',
    hrefs: [
      '/console/tenants',
      '/console/branches',
      '/console/food-court/vendors',
      '/console/food-truck/routes',
      '/console/food-truck/stops',
      '/console/mobile-cafe/routes',
      '/console/qr',
      '/console/website',
      '/console/notifications',
      '/console/settings/configuration',
    ],
  },
  {
    key: 'team',
    icon: 'Users',
    hrefs: ['/console/staff', '/console/roles', '/console/permissions'],
  },
  {
    key: 'money',
    icon: 'Wallet',
    hrefs: ['/console/settlement', '/console/billing'],
  },
  {
    key: 'reports',
    icon: 'BarChart3',
    hrefs: ['/console/analytics', '/console/branches/analytics', '/console/audit-logs', '/console/rbac/audit'],
  },
] as const

export type AdminNavGroupKey = (typeof ADMIN_NAV_GROUPS)[number]['key'] | 'other'

export interface AdminNavGroup {
  key: AdminNavGroupKey
  icon: string
  items: NavItem[]
}

export function groupAdminNav(items: readonly NavItem[]): AdminNavGroup[] {
  const left = new Map(items.map((item) => [item.href, item]))
  const groups: AdminNavGroup[] = []
  for (const { key, icon, hrefs } of ADMIN_NAV_GROUPS) {
    const own = hrefs.flatMap((href) => {
      const item = left.get(href)
      left.delete(href)
      return item ? [item] : []
    })
    if (own.length > 0) groups.push({ key, icon, items: own })
  }
  if (left.size > 0) groups.push({ key: 'other', icon: 'Layers', items: [...left.values()] })
  return groups
}

/** The menu address of the open page: /console/branches/analytics is not "Branches". */
export function activeNavHref(pathname: string, hrefs: readonly string[]): string | undefined {
  return hrefs
    .filter((href) => pathname === href || pathname.startsWith(href + '/'))
    .sort((a, b) => b.length - a.length)[0]
}
