/**
 * How a branch's tables were used over some days (phase 6): visits, guests,
 * time taken within opening hours, turns and seat fill per table, and
 * arrivals by hour of the day.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { consoleFloorPlanService } from './floor-plan.service'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

export interface TableStatRow {
  id: string
  code: string
  name: string
  seats: number
  floor_id: string
  floor_name: string
  /** Guests who came (walk-ins too). */
  visits: number
  guests: number
  no_shows: number
  walk_ins: number
  occupied_minutes: number
  /** Share of the opening hours it was taken, 0..1. */
  occupancy: number
  turns_per_day: number
  /** Share of its seats with a guest at its visits, 0..1. */
  seat_fill: number
}

export interface TableStats {
  from: string
  to: string
  open_days: number
  open_minutes: number
  tables: TableStatRow[]
  totals: {
    visits: number
    guests: number
    no_shows: number
    walk_ins: number
    occupancy: number
    average_party: number
  }
  hours: { hour: number; visits: number; guests: number }[]
}

export const STAT_RANGES = [7, 30, 90] as const
export type StatRange = (typeof STAT_RANGES)[number]

/** Deterministic made-up numbers for mock mode, from the plan's tables. */
async function mockStats(tenantId: string, branchId: string, days: number): Promise<TableStats> {
  const plan = await consoleFloorPlanService.layout(tenantId, branchId)
  const tables = plan.floors.flatMap((f) => f.tables.map((t) => ({ t, floor: f })))
  const openDays = days
  const openMinutes = openDays * 600
  const rows: TableStatRow[] = tables.map(({ t, floor }, i) => {
    const occupancy = Math.round((0.15 + ((i * 37) % 60) / 100) * 1000) / 1000
    const visits = Math.round(occupancy * openDays * 3)
    const guests = Math.round(visits * Math.min(t.seats, 2 + (i % 3)))
    return {
      id: t.id, code: t.code, name: t.name, seats: t.seats, floor_id: floor.id, floor_name: floor.name,
      visits, guests, no_shows: Math.round(visits / 12), walk_ins: Math.round(visits / 4),
      occupied_minutes: Math.round(occupancy * openMinutes), occupancy,
      turns_per_day: Math.round((visits / openDays) * 100) / 100,
      seat_fill: visits ? Math.round(Math.min(1, guests / (visits * t.seats)) * 1000) / 1000 : 0,
    }
  })
  const visits = rows.reduce((s, r) => s + r.visits, 0)
  const guests = rows.reduce((s, r) => s + r.guests, 0)
  const curve = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 9, 6, 2, 2, 3, 7, 12, 14, 9, 3, 0]
  const sum = curve.reduce((a, b) => a + b, 0)
  const today = new Date()
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  return {
    from: iso(new Date(today.getTime() - (days - 1) * 86_400_000)), to: iso(today),
    open_days: openDays, open_minutes: openMinutes, tables: rows,
    totals: {
      visits, guests, no_shows: rows.reduce((s, r) => s + r.no_shows, 0), walk_ins: rows.reduce((s, r) => s + r.walk_ins, 0),
      occupancy: rows.length ? Math.round((rows.reduce((s, r) => s + r.occupancy, 0) / rows.length) * 1000) / 1000 : 0,
      average_party: visits ? Math.round((guests / visits) * 10) / 10 : 0,
    },
    hours: curve.map((w, hour) => ({ hour, visits: Math.round((visits * w) / sum), guests: Math.round((guests * w) / sum) }))
      .filter((h, hour) => curve[hour] > 0),
  }
}

export const tableStatsService = {
  /** The last ``days`` of the branch's own calendar, today included. */
  async stats(tenantId: string, branchId: string, days: number): Promise<TableStats> {
    if (USE_MOCK) return mockStats(tenantId, branchId, days)
    const { data } = await api.get<TableStats>(ENDPOINTS.FLOOR_PLANS.CONSOLE_STATS(tenantId, branchId), { params: { days } })
    return data
  },
}
