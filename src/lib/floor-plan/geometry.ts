/**
 * Floor plan geometry, in centimetres. A shape's x/y is its centre; rotation
 * turns it clockwise (degrees) around that centre, like SVG's rotate().
 */
import type { PlanFloor, PlanShape, PlanTable } from '@/types/floor-plan'

export interface Point {
  x: number
  y: number
}

export const MIN_SIZE = 10

export function snap(value: number, grid: number): number {
  return grid > 1 ? Math.round(value / grid) * grid : Math.round(value)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** 0–359. */
export function normalizeAngle(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360
}

/** A vector turned by -deg: from the page into a shape's own frame. */
export function toLocal(dx: number, dy: number, deg: number): Point {
  const r = (-deg * Math.PI) / 180
  return { x: dx * Math.cos(r) - dy * Math.sin(r), y: dx * Math.sin(r) + dy * Math.cos(r) }
}

/** Keep a centre on the floor (the server refuses one outside it). */
export function clampToFloor<T extends Pick<PlanShape, 'x' | 'y'>>(item: T, floor: Pick<PlanFloor, 'width_cm' | 'height_cm'>): T {
  return { ...item, x: clamp(Math.round(item.x), 0, floor.width_cm), y: clamp(Math.round(item.y), 0, floor.height_cm) }
}

/** Angle (0–359) from a centre to a point, 0 = straight up, clockwise. */
export function angleTo(center: Point, p: Point): number {
  return normalizeAngle((Math.atan2(p.y - center.y, p.x - center.x) * 180) / Math.PI + 90)
}

/** The four corners of a rotated shape, for bounds and hit tests. */
export function corners(s: Pick<PlanShape, 'x' | 'y' | 'width' | 'height' | 'rotation'>): Point[] {
  const r = (s.rotation * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const lx = (sx * s.width) / 2
    const ly = (sy * s.height) / 2
    return { x: s.x + lx * cos - ly * sin, y: s.y + lx * sin + ly * cos }
  })
}

/** Chairs drawn around a table, in the table's own frame (centre 0,0). */
export function chairSpots(t: Pick<PlanTable, 'shape' | 'seats' | 'width' | 'height' | 'kind'>): Point[] {
  if (t.kind === 'seat' || t.seats < 1) return []
  const gap = 18
  const n = t.seats
  if (t.shape === 'round' || t.shape === 'oval') {
    const rx = t.width / 2 + gap
    const ry = t.height / 2 + gap
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n - Math.PI / 2
      return { x: rx * Math.cos(a), y: ry * Math.sin(a) }
    })
  }
  // Square tables: one side after another; long tables: along the long sides first.
  const wide = t.width >= t.height
  const sides: Array<'top' | 'bottom' | 'left' | 'right'> =
    t.shape === 'square' ? ['top', 'right', 'bottom', 'left'] : wide ? ['top', 'bottom'] : ['left', 'right']
  const ends: Array<'top' | 'bottom' | 'left' | 'right'> = wide ? ['left', 'right'] : ['top', 'bottom']
  const counts = new Map<string, number>()
  // Ends of a long table take one chair each once the sides hold three or more.
  const useEnds = t.shape !== 'square' && n >= 6
  const around = useEnds ? [...sides] : sides
  let rest = n - (useEnds ? 2 : 0)
  for (let i = 0; rest > 0; i++, rest--) {
    const side = around[i % around.length]
    counts.set(side, (counts.get(side) ?? 0) + 1)
  }
  if (useEnds) for (const e of ends) counts.set(e, 1)
  const spots: Point[] = []
  for (const [side, count] of counts) {
    for (let i = 0; i < count; i++) {
      const f = (i + 1) / (count + 1)
      if (side === 'top') spots.push({ x: -t.width / 2 + f * t.width, y: -t.height / 2 - gap })
      if (side === 'bottom') spots.push({ x: -t.width / 2 + f * t.width, y: t.height / 2 + gap })
      if (side === 'left') spots.push({ x: -t.width / 2 - gap, y: -t.height / 2 + f * t.height })
      if (side === 'right') spots.push({ x: t.width / 2 + gap, y: -t.height / 2 + f * t.height })
    }
  }
  return spots
}

/** Next free code with a prefix: T-01, T-02… (any case counts as taken). */
export function nextCode(floors: PlanFloor[], prefix: string): string {
  const taken = new Set(floors.flatMap((f) => f.tables.map((t) => t.code.toLowerCase())))
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`, 'i')
  let n = 1 + Math.max(0, ...floors.flatMap((f) => f.tables.map((t) => Number(re.exec(t.code)?.[1] ?? 0))))
  while (taken.has(`${prefix}-${String(n).padStart(2, '0')}`.toLowerCase())) n++
  return `${prefix}-${String(n).padStart(2, '0')}`
}
