/**
 * Parked features: built, but locked and hidden until their own phase.
 *
 * A locked feature has no menu entry, its console pages show a "coming in a
 * later phase" notice instead of the tool, and the backend refuses its writes
 * (see WEBSITE_BUILDER_LOCKED in the backend settings). The code stays in place:
 * set the flag to false here and on the backend to bring it back.
 *
 * Website builder — everything that lets an owner design their public site:
 * the /console/website builder (theme, sections, hero, content, branch
 * overrides, media), its platform configuration module, and the ready-made
 * website designs in /console/platform/presets. The public site keeps showing
 * whatever layout a business already has (or the defaults).
 *
 * Promotions, events, vendors — screens are built but the backend for them is
 * not yet (no API): locked for the pilot so nobody lands on an empty page.
 * Their public pages answer "not found"; console pages show the notice.
 * Loyalty was here until its backend (phase 3, /api/loyalty/) arrived.
 *
 * Vertical tools — placeholder console pages with no tool yet (happy hour,
 * food-court seating, food-truck and mobile-cafe routes and stops).
 */
export const LOCKED_FEATURES = {
  websiteBuilder: true,
  promotions: true,
  loyalty: false,
  events: true,
  vendors: true,
  verticalTools: true,
} as const

export type LockedFeature = keyof typeof LOCKED_FEATURES

export function isFeatureLocked(feature: LockedFeature): boolean {
  return LOCKED_FEATURES[feature]
}

/** Routes that belong to a locked feature (exact path or below it). */
const LOCKED_ROUTES: Record<LockedFeature, readonly string[]> = {
  websiteBuilder: ['/console/website'],
  promotions: ['/promotions', '/console/promotions', '/console/bar/happy-hour', '/console/cafe/happy-hour'],
  loyalty: ['/loyalty', '/console/loyalty', '/console/cafe/loyalty', '/console/mobile-cafe/loyalty'],
  events: ['/events', '/console/bar/events'],
  vendors: ['/vendors', '/console/vendors', '/console/food-court/vendors'],
  verticalTools: ['/console/food-court/seating', '/console/food-truck/routes', '/console/food-truck/stops', '/console/mobile-cafe/routes'],
}

/** Sections of a business's branch site (/<business>/<branch>/<section>). */
const LOCKED_BRANCH_SECTIONS: Partial<Record<LockedFeature, string>> = {
  promotions: 'promotions',
  loyalty: 'loyalty',
  events: 'events',
}

/** Top-level app folders: a path under one of these is never a branch site. */
const APP_ROOTS = new Set(['console', 'api', 'platform-admin', 'dashboard', 'business', 'checkout', 'order', 'table'])

/** The locked feature a path belongs to, or null. */
export function lockedFeatureFor(href: string | null | undefined): LockedFeature | null {
  if (!href) return null
  const path = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  for (const feature of Object.keys(LOCKED_ROUTES) as LockedFeature[]) {
    if (!isFeatureLocked(feature)) continue
    if (LOCKED_ROUTES[feature].some((r) => path === r || path.startsWith(`${r}/`))) return feature
  }
  const parts = path.split('/').filter(Boolean)
  if (parts.length >= 3 && !APP_ROOTS.has(parts[0])) {
    for (const [feature, section] of Object.entries(LOCKED_BRANCH_SECTIONS) as [LockedFeature, string][]) {
      if (isFeatureLocked(feature) && parts[2] === section) return feature
    }
  }
  return null
}

export function isLockedRoute(href: string | null | undefined): boolean {
  return lockedFeatureFor(href) !== null
}

/** Platform configuration modules that belong to a locked feature. */
const LOCKED_CONFIG_MODULES: Partial<Record<LockedFeature, readonly string[]>> = {
  websiteBuilder: ['website_builder'],
}

export function isLockedConfigModule(moduleId: string): boolean {
  return (Object.keys(LOCKED_CONFIG_MODULES) as LockedFeature[]).some(
    (feature) => isFeatureLocked(feature) && (LOCKED_CONFIG_MODULES[feature] ?? []).includes(moduleId),
  )
}
