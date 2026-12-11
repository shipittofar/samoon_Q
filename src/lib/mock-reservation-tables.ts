/**
 * Mock mode (NEXT_PUBLIC_USE_MOCK): a small set of floor plan tables, so the
 * table choices of booking and changing a reservation can be tried offline.
 */
import type { ReservationTable } from '@/types'

export interface MockTable extends ReservationTable {
  kind: 'table' | 'seat'
  min_party: number
  max_party: number
  bookable: boolean
  tags: string[]
  floor_id: string
}

const floor = { floor_id: 'mock-floor-1', floor_name: 'Ground floor' }

export const MOCK_TABLES: MockTable[] = [
  { id: 'mock-table-t1', code: 'T-01', name: '', seats: 2, min_party: 1, max_party: 2, kind: 'table', bookable: true, tags: ['window'], area_name: 'Hall', ...floor },
  { id: 'mock-table-t2', code: 'T-02', name: '', seats: 4, min_party: 1, max_party: 4, kind: 'table', bookable: true, tags: [], area_name: 'Hall', ...floor },
  { id: 'mock-table-t3', code: 'T-03', name: 'By the fountain', seats: 6, min_party: 3, max_party: 6, kind: 'table', bookable: true, tags: ['outdoor'], area_name: 'Terrace', ...floor },
  { id: 'mock-table-vip', code: 'VIP', name: '', seats: 8, min_party: 1, max_party: 8, kind: 'table', bookable: false, tags: ['private'], area_name: '', ...floor },
]

/** Tables a party may be offered, best first (fewest empty chairs). */
export function mockTablesFor(guests: number): MockTable[] {
  return MOCK_TABLES
    .filter((t) => t.bookable && t.min_party <= guests && guests <= t.max_party)
    .sort((a, b) => Number(a.seats < guests) - Number(b.seats < guests) || Math.abs(a.seats - guests) - Math.abs(b.seats - guests))
}

/** The table a mock booking gets: the chosen one, else the best. */
export function mockTableFor(guests: number, tableId?: string | null): ReservationTable[] {
  const offered = mockTablesFor(guests)
  const table = tableId ? offered.find((t) => t.id === tableId) : offered[0]
  if (!table) return []
  const { id, code, name, seats, floor_name, area_name } = table
  return [{ id, code, name, seats, floor_name, area_name }]
}
