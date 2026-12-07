/**
 * Reservation picker data: bookable branches from Discover, search and
 * "near me" sorting. The rule itself lives in ./reservation-rule.
 */
import type { GeoPoint } from '@/types/branch'
import type { PublicBranchInfo } from '@/types/marketplace'
import type { DiscoverItem } from '@/lib/discover-adapter'
import { distanceKm, isValidGeoPoint } from '@/lib/geo'
import { normalizeSearchText } from '@/lib/search-normalize'
import { branchTakesReservations } from '@/lib/reservation-rule'

export { branchTakesReservations, anyBranchTakesReservations } from '@/lib/reservation-rule'

/** One bookable branch, as the reservation picker lists it. */
export interface ReservationPlace {
  tenantId: string
  tenantSlug: string
  tenantName: string
  logo?: string
  branchId: string
  branchSlug: string
  branchName: string
  city?: string
  address?: string
  /** Null when the branch has no usable pin (left out of "near me"). */
  point: GeoPoint | null
  openNow?: boolean
}

export interface ReservationPlaceWithDistance extends ReservationPlace {
  distanceKm: number
}

function branchGeoPoint(branch: Pick<PublicBranchInfo, 'latitude' | 'longitude'>): GeoPoint | null {
  if (branch.latitude == null || branch.longitude == null) return null
  const p = { lat: Number(branch.latitude), lng: Number(branch.longitude) }
  return isValidGeoPoint(p) ? p : null
}

/** Every branch with its reservation switch on, flattened from Discover rows. */
export function buildReservationPlaces(items: readonly DiscoverItem[]): ReservationPlace[] {
  const places: ReservationPlace[] = []
  for (const { tenant, branches } of items) {
    for (const branch of branches) {
      if (!branchTakesReservations(branch) || !branch.slug) continue
      places.push({
        tenantId: tenant.id,
        tenantSlug: tenant.slug,
        tenantName: tenant.name,
        logo: tenant.discoverAvatar || tenant.image || branch.logo,
        branchId: branch.id,
        branchSlug: branch.slug,
        branchName: branch.name,
        city: branch.city,
        address: branch.address,
        point: branchGeoPoint(branch),
        openNow: branch.openNow,
      })
    }
  }
  return places
}

/** Business name, branch name, city or address contains every word typed. */
export function filterReservationPlaces(places: readonly ReservationPlace[], query: string): ReservationPlace[] {
  const words = normalizeSearchText(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...places]
  return places.filter((p) => {
    const text = normalizeSearchText([p.tenantName, p.branchName, p.city, p.address].filter(Boolean).join(' '))
    return words.every((w) => text.includes(w))
  })
}

/** Branches with a pin, nearest first; branches without a pin are left out. */
export function sortReservationPlacesByDistance(
  places: readonly ReservationPlace[],
  origin: GeoPoint,
): ReservationPlaceWithDistance[] {
  return places
    .filter((p): p is ReservationPlace & { point: GeoPoint } => p.point !== null)
    .map((p) => ({ ...p, distanceKm: distanceKm(origin, p.point) }))
    .sort((a, b) => a.distanceKm - b.distanceKm || a.tenantName.localeCompare(b.tenantName))
}

/** The booking page of one branch (the same reservation page, branch chosen). */
export function reservationHref(place: Pick<ReservationPlace, 'tenantSlug' | 'branchSlug'>): string {
  return `/${encodeURIComponent(place.tenantSlug)}/${encodeURIComponent(place.branchSlug)}/reservation`
}
