/**
 * Reservations booked by floor plan table (phase 4): the free tables guests
 * may choose, the customer changing their own reservation, and staff seating a
 * reservation at other (or several) tables.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { normalizeReservation, type ReservationApi } from './combined.service'
import { normalizeDaySlots, type DaySlot } from '@/lib/reservation-slots'
import { MOCK_TABLES, mockTableFor, mockTablesFor } from '@/lib/mock-reservation-tables'
import { MOCK_RESERVATIONS } from '@/lib/mock-data'
import { mockFloorLive } from '@/lib/mock-floor-live'
import { mockPlanTableFor, mockPlanTablesFor } from './floor-plan.service'
import type { Reservation } from '@/types'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const delay = (ms = 400) => new Promise((r) => setTimeout(r, ms))

/** A table guests may choose for a free time. */
export interface FreeTable {
  id: string
  code: string
  name: string
  kind: 'table' | 'seat'
  seats: number
  tags: string[]
  floor_name: string
  area_name: string
}

/** A table of the branch as staff choose tables for one reservation. */
export interface TableOption {
  id: string
  code: string
  name: string
  kind: 'table' | 'seat'
  seats: number
  min_party: number
  max_party: number
  /** Off: never offered online; staff may still seat guests there. */
  bookable: boolean
  floor_id: string
  floor_name: string
  area_name: string
  /** The party size is within its range. */
  suits: boolean
  /** No other reservation holds it during this one. */
  free: boolean
  /** This reservation holds it. */
  selected: boolean
}

/** What the customer changes; each field left out stays as it is. */
export interface ReservationChanges {
  date?: string
  time?: string
  guests?: number
  /** A table from the free ones; null: any free table that suits them. */
  table_id?: string | null
  notes?: string
}

/** Server refusals the customer can act on (core/exceptions/reservations.py). */
export const CHANGE_REFUSALS = [
  'reservation_time_unavailable',
  'reservation_table_unavailable',
  'reservation_already_booked',
  'reservation_not_movable',
  'party_size_exceeds_capacity',
  'reservations_disabled',
] as const
export type ChangeRefusal = (typeof CHANGE_REFUSALS)[number]

export function changeRefusal(err: unknown): ChangeRefusal | undefined {
  const code = (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code
  return (CHANGE_REFUSALS as readonly string[]).includes(code ?? '') ? (code as ChangeRefusal) : undefined
}

const freeRow = ({ id, code, name, kind, seats, tags, floor_name, area_name }: FreeTable): FreeTable =>
  ({ id, code, name, kind, seats, tags, floor_name, area_name })

export const reservationTablesService = {
  /** Free tables guests may choose at a time, best first; empty when the branch is not booked by table. */
  async freeTables(branchId: string, date: string, time: string, guests: number): Promise<FreeTable[]> {
    if (USE_MOCK) {
      await delay()
      return mockPlanTablesFor(branchId, guests) ?? mockTablesFor(guests).map(freeRow)
    }
    const { data } = await api.get<FreeTable[]>(ENDPOINTS.RESERVATIONS.AVAILABLE_TABLES, {
      params: { branch_id: branchId, date, time, guests },
    })
    return data
  },

  /** Every time of a day for the customer's own reservation (it does not block itself). */
  async changeSlots(id: string, date: string, guests: number): Promise<DaySlot[]> {
    if (USE_MOCK) {
      await delay()
      return normalizeDaySlots(['18:00', '18:30', { time: '19:00', status: 'full' }, '19:30', '20:00', '20:30', '21:00'])
    }
    const { data } = await api.get<unknown>(ENDPOINTS.RESERVATIONS.CHANGE_SLOTS(id), { params: { date, guests } })
    return normalizeDaySlots(data)
  },

  /** Tables the customer's own reservation could move to, its own included, best first. */
  async changeTables(id: string, date: string, time: string, guests: number): Promise<FreeTable[]> {
    if (USE_MOCK) {
      await delay()
      const branchId = MOCK_RESERVATIONS.find((r) => r.id === id)?.branch_id
      return mockPlanTablesFor(branchId, guests) ?? mockTablesFor(guests).map(freeRow)
    }
    const { data } = await api.get<FreeTable[]>(ENDPOINTS.RESERVATIONS.CHANGE_TABLES(id), {
      params: { date, time, guests },
    })
    return data
  },

  /** The customer changes their own open reservation. */
  async changeMine(id: string, changes: ReservationChanges): Promise<Reservation> {
    if (USE_MOCK) {
      await delay()
      const row = MOCK_RESERVATIONS.find((r) => r.id === id)
      const base = row ?? ({ id, status: 'confirmed', created_at: new Date().toISOString() } as Reservation)
      const guests = changes.guests ?? base.guests
      return {
        ...base,
        ...(changes.date ? { date: changes.date } : {}),
        ...(changes.time ? { time: changes.time } : {}),
        ...(changes.notes !== undefined ? { notes: changes.notes } : {}),
        guests,
        tables: mockPlanTableFor(base.branch_id, guests, changes.table_id) ?? mockTableFor(guests, changes.table_id),
      }
    }
    const { guests, ...rest } = changes
    const { data } = await api.patch<ReservationApi>(ENDPOINTS.RESERVATIONS.DETAIL(id), {
      ...rest,
      ...(guests !== undefined ? { party_size: guests } : {}),
    })
    return normalizeReservation(data)
  },

  /** Every table of the branch for one reservation: suits, free, held by it (console). */
  async tableOptions(tenantId: string, id: string): Promise<TableOption[]> {
    if (USE_MOCK) {
      await delay()
      const live = mockFloorLive.tableOptions(id)
      if (live) return live
      const res = MOCK_RESERVATIONS.find((r) => r.id === id)
      const guests = res?.guests ?? 2
      const mine = new Set((res?.tables ?? []).map((t) => t.id))
      return MOCK_TABLES.map(({ tags: _tags, ...t }) => ({
        ...t,
        suits: t.min_party <= guests && guests <= t.max_party,
        free: t.id !== 'mock-table-t2' || mine.has(t.id),
        selected: mine.has(t.id),
      }))
    }
    const { data } = await api.get<TableOption[]>(ENDPOINTS.RESERVATIONS.CONSOLE_TABLES(tenantId, id))
    return data
  },

  /** Staff seat a reservation at these tables (none clears them). */
  async setTables(tenantId: string, id: string, tableIds: string[]): Promise<Reservation> {
    if (USE_MOCK) {
      await delay()
      const live = mockFloorLive.setTables(id, tableIds)
      if (live) return live
      const res = MOCK_RESERVATIONS.find((r) => r.id === id)
      if (!res) throw new Error(`Reservation ${id} not found`)
      res.tables = MOCK_TABLES.filter((t) => tableIds.includes(t.id))
        .map(({ id: tid, code, name, seats, floor_name, area_name }) => ({ id: tid, code, name, seats, floor_name, area_name }))
      return { ...res }
    }
    const { data } = await api.put<ReservationApi>(ENDPOINTS.RESERVATIONS.CONSOLE_TABLES(tenantId, id), {
      table_ids: tableIds,
    })
    return normalizeReservation(data)
  },
}
