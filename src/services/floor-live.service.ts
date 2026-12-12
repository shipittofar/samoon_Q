/**
 * The staff's live floor view (phase 5): what is happening at each table of a
 * branch now, and walk-in guests seated at a free table. The plan's drawing
 * comes from the floor plan layout; this gives the live state by table id.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { normalizeReservation, type ReservationApi } from './combined.service'
import { consoleFloorPlanService } from './floor-plan.service'
import { mockFloorLive } from '@/lib/mock-floor-live'
import type { Reservation, ReservationSource, ReservationStatus } from '@/types'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

/**
 * free: nothing now. reserved: its next reservation starts within the hour.
 * due: a reservation's time has come and its guests are not seated (late
 * after 15 minutes). seated: guests are there (or ordered from its QR code).
 */
export type LiveTableState = 'free' | 'reserved' | 'due' | 'seated'
export const LIVE_STATES: readonly LiveTableState[] = ['free', 'reserved', 'due', 'seated']

export interface LiveReservation {
  id: string
  guest_name: string
  guest_phone: string
  party_size: number
  status: ReservationStatus
  source: ReservationSource
  notes: string
  /** The branch's local day and times. */
  date: string
  time: string
  ends: string
  starts_at: string
  ends_at: string
  late: boolean
  table_ids: string[]
  table_codes: string[]
}

export interface LiveTable {
  id: string
  state: LiveTableState
  /** The reservation behind the state (none for free, or seated by an order). */
  reservation: LiveReservation | null
  /** Its next reservation after that one. */
  next: LiveReservation | null
  orders: { open: number; ready: number }
}

export interface LiveFloor {
  now: string
  /** The branch's local time now ("19:42"). */
  time: string
  tables: LiveTable[]
  /** Reservations due soon (or seated) without a table. */
  unplaced: LiveReservation[]
}

/** A branch's local day, table by table (the staff's timeline). */
export interface FloorTimeline {
  /** The branch's local day (YYYY-MM-DD). */
  date: string
  /** The day has no opening hours (the default hours are shown). */
  closed: boolean
  /** The branch's time zone: the axis hours are read there. */
  zone: string
  /** Whole hours spanning the opening hours and every reservation of the day. */
  start: string
  end: string
  now: string
  tables: { id: string; bookings: LiveReservation[] }[]
  /** The day's reservations without a table. */
  unplaced: LiveReservation[]
}

export interface WalkIn {
  tableIds: string[]
  guests: number
  name?: string
  phone?: string
  notes?: string
}

/** Minutes walk-in guests need before the table's next reservation (server: WALK_IN_SHORTEST). */
export const WALK_IN_SHORTEST = 30

/** Minutes from the live view's "now" until a reservation starts. */
export function minutesUntil(live: Pick<LiveFloor, 'now'>, r: Pick<LiveReservation, 'starts_at'>): number {
  return Math.floor((Date.parse(r.starts_at) - Date.parse(live.now)) / 60_000)
}

/** Walk-ins may sit at a table that is free (or reserved) for long enough. */
export function walkInRoom(live: LiveFloor, table: LiveTable): 'ok' | 'busy' | 'too_soon' {
  if (table.state === 'seated' || table.state === 'due') return 'busy'
  const coming = table.state === 'reserved' ? table.reservation : table.next
  return coming && minutesUntil(live, coming) < WALK_IN_SHORTEST ? 'too_soon' : 'ok'
}

/** A live summary as the reservation screens' components take it. */
export function asReservation(r: LiveReservation, branchId: string): Reservation {
  return {
    id: r.id,
    branch_id: branchId,
    date: r.date,
    time: r.time,
    end_time: r.ends,
    reserved_at: r.starts_at,
    guests: r.party_size,
    name: r.guest_name,
    phone_number: r.guest_phone,
    notes: r.notes || undefined,
    status: r.status,
    source: r.source,
    tables: r.table_ids.map((id, i) => ({
      id, code: r.table_codes[i] ?? '', name: '', seats: 0, floor_name: '', area_name: '',
    })),
    created_at: r.starts_at,
  }
}

export const floorLiveService = {
  async live(tenantId: string, branchId: string): Promise<LiveFloor> {
    if (USE_MOCK) {
      const plan = await consoleFloorPlanService.layout(tenantId, branchId)
      return mockFloorLive.live(branchId, plan.floors.flatMap((f) => f.tables))
    }
    const { data } = await api.get<LiveFloor>(ENDPOINTS.FLOOR_PLANS.CONSOLE_LIVE(tenantId, branchId))
    return data
  },

  /** ``date``: the branch's local day; omitted, today. */
  async timeline(tenantId: string, branchId: string, date?: string): Promise<FloorTimeline> {
    if (USE_MOCK) {
      const plan = await consoleFloorPlanService.layout(tenantId, branchId)
      return mockFloorLive.timeline(branchId, plan.floors.flatMap((f) => f.tables), date)
    }
    const { data } = await api.get<FloorTimeline>(ENDPOINTS.FLOOR_PLANS.CONSOLE_TIMELINE(tenantId, branchId), {
      params: date ? { date } : undefined,
    })
    return data
  },

  async walkIn(tenantId: string, branchId: string, body: WalkIn): Promise<Reservation> {
    if (USE_MOCK) return mockFloorLive.walkIn(branchId, body)
    const { data } = await api.post<ReservationApi>(ENDPOINTS.RESERVATIONS.CONSOLE_WALK_INS(tenantId, branchId), {
      table_ids: body.tableIds,
      party_size: body.guests,
      guest_name: body.name ?? '',
      guest_phone: body.phone ?? '',
      notes: body.notes ?? '',
    })
    return normalizeReservation(data)
  },
}
