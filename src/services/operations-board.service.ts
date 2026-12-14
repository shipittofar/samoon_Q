/**
 * The live operations board of one branch: open orders (pending to ready),
 * today's reservations still to come or seated, the waitlist, and counts
 * for the branch's day. Read from the real orders and reservations; the
 * console refetches it on every order, reservation and waitlist event.
 *
 * No money on purpose: every staff role may open the board.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

export type BoardOrderStatus = 'pending' | 'accepted' | 'preparing' | 'ready'
export const BOARD_ORDER_COLUMNS: readonly BoardOrderStatus[] = ['pending', 'accepted', 'preparing', 'ready']

export interface BoardOrder {
  id: string
  order_number: string
  status: BoardOrderStatus
  order_type: 'dine_in' | 'pickup' | 'delivery' | string
  table_number: number | null
  /** The floor plan table's name or code, when the order is at one. */
  table_label: string
  customer_name: string
  item_count: number
  items: { name: string; quantity: number }[]
  payment_status: string
  estimated_time: number | null
  created_at: string
  accepted_at: string | null
  /** When the order entered its current status. */
  status_since: string
  /** Pending past the branch's warning time, cooking past its estimate, or ready and not picked up. */
  late: boolean
}

export type BoardReservationStatus = 'pending' | 'confirmed' | 'seated'

export interface BoardReservation {
  id: string
  guest_name: string
  party_size: number
  reserved_at: string
  ends_at: string
  status: BoardReservationStatus
  source: 'online' | 'walk_in' | string
  tables: string[]
  notes: string
  /** Not seated 15 minutes after the booked time. */
  late: boolean
  /** Due within the next half hour. */
  arriving_soon: boolean
}

export interface BoardStats {
  open_orders: number
  pending_orders: number
  late_orders: number
  orders_today: number
  completed_today: number
  cancelled_today: number
  /** Average minutes from accepted to ready today (null = none ready yet). */
  avg_prep_minutes: number | null
  reservations_today: number
  guests_expected: number
  seated_now: number
  no_shows_today: number
  late_reservations: number
  waitlist_groups: number
  waitlist_guests: number
}

export interface OperationsBoard {
  branch_id: string
  time_zone: string
  /** The server's clock when the board was read (ages count from it, not the device clock). */
  server_time: string
  /** The branch's date (YYYY-MM-DD). */
  day: string
  stats: BoardStats
  orders: BoardOrder[]
  reservations: BoardReservation[]
}

function minutesFromNow(n: number): string {
  return new Date(Date.now() + n * 60_000).toISOString()
}

function mockBoard(branchId: string): OperationsBoard {
  const now = new Date().toISOString()
  return {
    branch_id: branchId,
    time_zone: '',
    server_time: now,
    day: now.slice(0, 10),
    stats: {
      open_orders: 2, pending_orders: 1, late_orders: 1, orders_today: 14, completed_today: 11, cancelled_today: 1,
      avg_prep_minutes: 16, reservations_today: 6, guests_expected: 9, seated_now: 1, no_shows_today: 0,
      late_reservations: 1, waitlist_groups: 1, waitlist_guests: 3,
    },
    orders: [
      {
        id: 'board-mock-1', order_number: 'ORD-0043', status: 'pending', order_type: 'pickup', table_number: null,
        table_label: '', customer_name: 'Reza K.', item_count: 2, items: [{ name: 'Pizza', quantity: 2 }],
        payment_status: 'pending', estimated_time: null, created_at: minutesFromNow(-4), accepted_at: null,
        status_since: minutesFromNow(-4), late: false,
      },
      {
        id: 'board-mock-2', order_number: 'ORD-0041', status: 'preparing', order_type: 'dine_in', table_number: 5,
        table_label: 'T5', customer_name: 'Sara', item_count: 3, items: [{ name: 'Kebab', quantity: 2 }, { name: 'Tea', quantity: 1 }],
        payment_status: 'pending', estimated_time: 15, created_at: minutesFromNow(-24), accepted_at: minutesFromNow(-23),
        status_since: minutesFromNow(-18), late: true,
      },
    ],
    reservations: [
      {
        id: 'board-mock-r1', guest_name: 'Ali', party_size: 4, reserved_at: minutesFromNow(20), ends_at: minutesFromNow(140),
        status: 'confirmed', source: 'online', tables: ['T2'], notes: '', late: false, arriving_soon: true,
      },
      {
        id: 'board-mock-r2', guest_name: 'Mina', party_size: 2, reserved_at: minutesFromNow(-50), ends_at: minutesFromNow(70),
        status: 'seated', source: 'online', tables: ['T7'], notes: '', late: false, arriving_soon: false,
      },
    ],
  }
}

export const operationsBoardService = {
  async get(tenantId: string, branchId: string): Promise<OperationsBoard> {
    if (USE_MOCK) return mockBoard(branchId)
    const { data } = await api.get<OperationsBoard>(ENDPOINTS.ORDERS.LIVE_BOARD(tenantId, branchId))
    return data
  },
}
