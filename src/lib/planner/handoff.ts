/**
 * Day route, screen 7: hand the driving part to a navigation app.
 *
 * Samoon keeps the route, the bookings and the stop actions; only
 * turn-by-turn guidance (heavy, needs live GPS in the background) goes to
 * the customer's navigation app. Google Maps takes every remaining stop in
 * one link. The other apps have no documented multi-stop link, so they get
 * the next stop only and the customer comes back to Samoon for the next one.
 */
import type { GeoPoint } from '@/types/branch'
import type { TravelMode } from '@/lib/travel'
import {
  buildMultiStopGoogleUrl,
  buildNavigationUrl,
  type NavigationAppId,
  type NavigationTemplates,
} from '@/lib/navigation/deep-links'

/** Apps whose links carry several stops in order. */
export const MULTI_STOP_APPS: ReadonlySet<NavigationAppId> = new Set(['google'])

export interface HandoffStop {
  point: GeoPoint
  label: string
}

export interface Handoff {
  url: string
  /** How many of the given stops the link covers (1 = next stop only). */
  stops: number
}

/**
 * Link for one app. `stops` are the remaining stops in route order; the
 * device's live position is the start, so it never goes into the link.
 */
export function handoffFor(
  app: NavigationAppId,
  stops: readonly HandoffStop[],
  mode: TravelMode,
  templates: NavigationTemplates = {},
): Handoff | null {
  if (!stops.length) return null
  if (MULTI_STOP_APPS.has(app) && stops.length > 1) {
    const url = buildMultiStopGoogleUrl(stops.map((s) => s.point), mode)
    // Google URLs take at most 9 waypoints + the destination.
    if (url) return { url, stops: Math.min(stops.length, 10) }
  }
  const next = stops[0]!
  return { url: buildNavigationUrl(app, { point: next.point, label: next.label }, mode, templates), stops: 1 }
}
