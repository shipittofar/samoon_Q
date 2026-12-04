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
 */
export const LOCKED_FEATURES = {
  websiteBuilder: true,
} as const

export type LockedFeature = keyof typeof LOCKED_FEATURES

export function isFeatureLocked(feature: LockedFeature): boolean {
  return LOCKED_FEATURES[feature]
}

/** Console routes that belong to a locked feature (exact path or below it). */
const LOCKED_ROUTES: Record<LockedFeature, readonly string[]> = {
  websiteBuilder: ['/console/website'],
}

export function isLockedRoute(href: string | null | undefined): boolean {
  if (!href) return false
  const path = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
  return (Object.keys(LOCKED_ROUTES) as LockedFeature[]).some(
    (feature) => isFeatureLocked(feature) && LOCKED_ROUTES[feature].some((r) => path === r || path.startsWith(`${r}/`)),
  )
}

/** Platform configuration modules that belong to a locked feature. */
const LOCKED_CONFIG_MODULES: Record<LockedFeature, readonly string[]> = {
  websiteBuilder: ['website_builder'],
}

export function isLockedConfigModule(moduleId: string): boolean {
  return (Object.keys(LOCKED_CONFIG_MODULES) as LockedFeature[]).some(
    (feature) => isFeatureLocked(feature) && LOCKED_CONFIG_MODULES[feature].includes(moduleId),
  )
}
