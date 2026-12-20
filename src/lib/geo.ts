/**
 * Geo helpers — Phase L1 (docs/BUSINESS_SERVICES_ROADMAP.md).
 *
 * Pure functions, no map SDK: distances, point-in-shape, and the single
 * place that decides a branch's effective service area. Straight-line
 * distance is used for fast filtering; real travel time (routing) comes
 * from the map provider in L3/L4 and only for the top candidates.
 */
import type {
  Branch,
  BranchServiceArea,
  GeoPoint,
  ServiceAreaZone,
} from '@/types/branch'
import { DEFAULT_VERTICAL, type VerticalDefinition } from '@/verticals'

const EARTH_RADIUS_KM = 6371.0088

const toRad = (deg: number) => (deg * Math.PI) / 180

export function isValidGeoPoint(p: Partial<GeoPoint> | null | undefined): p is GeoPoint {
  return (
    !!p &&
    typeof p.lat === 'number' &&
    typeof p.lng === 'number' &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180 &&
    // (0, 0) is "Null Island" — in practice an unset coordinate, never a real branch.
    !(p.lat === 0 && p.lng === 0)
  )
}

/** Great-circle (haversine) distance in kilometres. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Ray-casting point-in-polygon. Fine for city-scale polygons (the
 * equirectangular approximation error is negligible below ~100 km).
 */
export function isPointInPolygon(point: GeoPoint, polygon: readonly GeoPoint[]): boolean {
  if (polygon.length < 3) return false
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!
    const b = polygon[j]!
    const crosses =
      a.lat > point.lat !== b.lat > point.lat &&
      point.lng < ((b.lng - a.lng) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lng
    if (crosses) inside = !inside
  }
  return inside
}

export function branchPoint(branch: Pick<Branch, 'location'>): GeoPoint | null {
  const p = { lat: Number(branch.location?.latitude), lng: Number(branch.location?.longitude) }
  return isValidGeoPoint(p) ? p : null
}

export interface ServiceAreaOptions {
  /** Platform cap (maps.max_service_radius_km); radii above it are clamped. */
  maxRadiusKm?: number
}

/** What decides a branch's area: the owner's edit, its checkout, its city's border. */
export type ServiceAreaInput = Pick<Branch, 'serviceArea' | 'checkout'> & {
  /** The city's border (Branch.cityArea), once fetched. */
  cityArea?: GeoPoint[] | null
  /** The city's name, shown as the area's name. */
  city?: string | null
}

/** Usable border: at least a triangle. */
function borderOf(branch: ServiceAreaInput): GeoPoint[] | null {
  return branch.cityArea && branch.cityArea.length >= 3 ? branch.cityArea : null
}

/**
 * The effective service area of a branch:
 *   - the whole city (its border), with the parts the owner added or took
 *     away — what every branch has unless the owner edits it;
 *   - an older circle/polygon the owner saved, as it is;
 *   - while the city's border is not known yet: the delivery radius, else
 *     the vertical's default circle (as the backend does).
 * The mode is the owner's choice, else delivery when the branch delivers,
 * else the vertical's default. Circle radii are clamped to `maxRadiusKm`.
 */
export function resolveBranchServiceArea(
  branch: ServiceAreaInput,
  vertical: VerticalDefinition = DEFAULT_VERTICAL,
  options: ServiceAreaOptions = {},
): BranchServiceArea {
  const clamp = (km: number) =>
    options.maxRadiusKm && options.maxRadiusKm > 0 ? Math.min(km, options.maxRadiusKm) : km

  const own = branch.serviceArea
  if (own?.shape.type === 'circle') return { ...own, shape: { type: 'circle', radiusKm: clamp(own.shape.radiusKm) } }
  if (own?.shape.type === 'polygon') return own

  const delivers = Boolean(branch.checkout?.orderTypes?.delivery)
  const mode = own?.mode ?? (delivers ? 'delivery' : vertical.defaultServiceArea.mode)
  const border = borderOf(branch)
  if (border) {
    const edit = own?.shape.type === 'city' ? own.shape : null
    return {
      mode,
      shape: {
        type: 'city',
        ...(edit?.add?.length ? { add: edit.add } : {}),
        ...(edit?.remove?.length ? { remove: edit.remove } : {}),
        border,
        ...(branch.city ? { name: branch.city } : {}),
      },
    }
  }

  const delivery = branch.checkout?.delivery
  const deliveryRadius = typeof delivery?.radius === 'number' && delivery.radius > 0 ? delivery.radius : null
  if (deliveryRadius && delivers) {
    return { mode, shape: { type: 'circle', radiusKm: clamp(deliveryRadius) } }
  }
  return { mode, shape: { type: 'circle', radiusKm: clamp(vertical.defaultServiceArea.radiusKm) } }
}

/** Whether `user` lies inside `area`, centred on `center` (the branch). */
export function isInServiceArea(area: BranchServiceArea, center: GeoPoint, user: GeoPoint): boolean {
  const shape = area.shape
  if (shape.type === 'circle') return distanceKm(center, user) <= shape.radiusKm
  if (shape.type === 'polygon') return isPointInPolygon(user, shape.points)
  if (!shape.border) return false
  if (shape.remove?.some((part) => isPointInPolygon(user, part))) return false
  if (shape.add?.some((part) => isPointInPolygon(user, part))) return true
  return isPointInPolygon(user, shape.border)
}

/** The owner's edit as saved: the runtime-only border and name are dropped. */
export function serviceAreaForSave(area: BranchServiceArea): BranchServiceArea {
  if (area.shape.type !== 'city') return area
  const { add, remove } = area.shape
  return {
    mode: area.mode,
    shape: { type: 'city', ...(add?.length ? { add } : {}), ...(remove?.length ? { remove } : {}) },
  }
}

/** The zone (fee/ETA band) that applies at `km`, if the area defines zones. */
export function zoneForDistance(area: BranchServiceArea, km: number): ServiceAreaZone | undefined {
  return [...(area.zones ?? [])].sort((a, b) => a.upToKm - b.upToKm).find((z) => km <= z.upToKm)
}

export interface ServiceAreaCheck {
  distanceKm: number
  inside: boolean
  area: BranchServiceArea
  zone?: ServiceAreaZone
}

/**
 * One call for UI and ranking: distance to the branch, whether the user is
 * inside its effective area, and the matching zone. Null when either point
 * is missing/invalid (never pretend a branch is near when we can't tell).
 */
export function checkServiceArea(
  branch: ServiceAreaInput & Pick<Branch, 'location'>,
  user: GeoPoint | null | undefined,
  vertical: VerticalDefinition = DEFAULT_VERTICAL,
  options: ServiceAreaOptions = {},
): ServiceAreaCheck | null {
  const center = branchPoint(branch)
  if (!center || !isValidGeoPoint(user)) return null
  const area = resolveBranchServiceArea(branch, vertical, options)
  const km = distanceKm(center, user)
  return { distanceKm: km, inside: isInServiceArea(area, center, user), area, zone: zoneForDistance(area, km) }
}

/** [south, west, north, east] */
export type GeoBounds = [number, number, number, number]

export function isInBounds(p: GeoPoint, [s, w, n, e]: GeoBounds): boolean {
  return p.lat >= s && p.lat <= n && (w <= e ? p.lng >= w && p.lng <= e : p.lng >= w || p.lng <= e)
}

/** Bounding box [south, west, north, east] covering a circle — for map fitting and bbox queries. */
export function circleBounds(center: GeoPoint, radiusKm: number): [number, number, number, number] {
  const dLat = (radiusKm / EARTH_RADIUS_KM) * (180 / Math.PI)
  const dLng = dLat / Math.max(Math.cos(toRad(center.lat)), 1e-6)
  return [center.lat - dLat, center.lng - dLng, center.lat + dLat, center.lng + dLng]
}

/** Shortest distance (km) from a point to a polygon's edge; 0 inside. City scale (flat-earth per edge). */
export function distanceToPolygonKm(point: GeoPoint, polygon: readonly GeoPoint[]): number {
  if (polygon.length < 2) return polygon[0] ? distanceKm(point, polygon[0]) : Infinity
  if (polygon.length >= 3 && isPointInPolygon(point, polygon)) return 0
  const kx = Math.cos(toRad(point.lat)) * ((Math.PI * EARTH_RADIUS_KM) / 180)
  const ky = (Math.PI * EARTH_RADIUS_KM) / 180
  let best = Infinity
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j]!
    const b = polygon[i]!
    const ax = (a.lng - point.lng) * kx
    const ay = (a.lat - point.lat) * ky
    const bx = (b.lng - point.lng) * kx
    const by = (b.lat - point.lat) * ky
    const dx = bx - ax
    const dy = by - ay
    const len = dx * dx + dy * dy
    const t = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0
    const d = Math.hypot(ax + t * dx, ay + t * dy)
    if (d < best) best = d
  }
  return best
}

/** Inside the region or within `marginKm` of its border ("the city and around it"). */
export function isInRegion(point: GeoPoint, polygon: readonly GeoPoint[], marginKm: number): boolean {
  return distanceToPolygonKm(point, polygon) <= marginKm
}

/** Average of the border points — a good enough centre for a city. */
export function polygonCenter(polygon: readonly GeoPoint[]): GeoPoint | null {
  if (!polygon.length) return null
  const s = polygon.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), { lat: 0, lng: 0 })
  return { lat: s.lat / polygon.length, lng: s.lng / polygon.length }
}
