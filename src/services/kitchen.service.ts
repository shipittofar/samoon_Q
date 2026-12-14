/**
 * The kitchen display queue of one branch: orders accepted (to start),
 * preparing and ready (to serve or hand over). Pending orders are only
 * counted: they must be accepted in the orders list first.
 *
 * The kitchen moves an order with the order status endpoint
 * (accepted → preparing → ready); serving stays with the floor staff.
 *
 * Timing (settings.timing_enabled): each dish gets `start_by`, so the whole
 * order is ready together at the order's `target_at`. The kitchen starts and
 * finishes dishes one by one (or a batch at once); the order follows.
 * Batches (settings.batch_alerts_enabled): the same dish in several orders,
 * due within the branch's window, made in one go.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

export type KitchenOrderStatus = 'accepted' | 'preparing' | 'ready'
export const KITCHEN_COLUMNS: readonly KitchenOrderStatus[] = ['accepted', 'preparing', 'ready']
/** The step a card's button takes, by the order's current status. */
export const KITCHEN_NEXT: Partial<Record<KitchenOrderStatus, KitchenOrderStatus>> = {
  accepted: 'preparing',
  preparing: 'ready',
}

export type KitchenItemStep = 'start' | 'ready' | 'reset'

export interface KitchenItem {
  /** Optional while an older backend is live (no per-dish steps then). */
  id?: string
  menu_item_id?: string | null
  name: string
  quantity: number
  notes: string
  extras: string[]
  /** Minutes the dish takes (the branch default when the menu has none). */
  prep_minutes?: number
  /** False: the menu has no time for this dish; the default was used. */
  prep_known?: boolean
  added_at?: string
  /** When to put it on (timing on, not started yet); null otherwise. */
  start_by?: string | null
  started_at?: string | null
  done_at?: string | null
  /** Key of the batch (in `KitchenQueue.batches`) this dish is part of. */
  batch?: string | null
}

export interface KitchenBatchLine {
  item_id: string
  order_id: string
  order_number: string
  table_number: number | null
  quantity: number
  notes: string
  started: boolean
  added_at: string
}

/** The same dish of several lines, made in one go. */
export interface KitchenBatch {
  key: string
  menu_item_id: string
  name: string
  start_at: string
  total_quantity: number
  started_quantity: number
  lines: KitchenBatchLine[]
}

export interface KitchenSettings {
  timing_enabled: boolean
  batch_alerts_enabled: boolean
  /** Dishes due within this many minutes of each other are batched. */
  batch_window_minutes: number
  /** For dishes without a preparation time on the menu. */
  default_prep_minutes: number
}

export interface KitchenOrder {
  id: string
  order_number: string
  status: KitchenOrderStatus
  order_type: 'dine_in' | 'pickup' | 'delivery' | string
  table_number: number | null
  customer_name: string
  notes: string
  /** Minutes the order was expected to take, when known. */
  estimated_time: number | null
  /** A pickup the customer wants ready at this time (null = as soon as possible). */
  ready_at: string | null
  /** When the whole order should be ready (timing on, still cooking). */
  target_at?: string | null
  created_at: string
  accepted_at: string
  preparing_at: string | null
  ready_since: string | null
  items: KitchenItem[]
}

export interface KitchenQueue {
  branch_id: string
  time_zone: string
  /** The server's clock when the queue was read (waiting times count from it, not the device clock). */
  server_time: string
  pending_count: number
  settings?: KitchenSettings
  batches?: KitchenBatch[]
  orders: KitchenOrder[]
}

function minutesAgo(n: number): string {
  return new Date(Date.now() - n * 60_000).toISOString()
}

let mockSettings: KitchenSettings = {
  timing_enabled: true, batch_alerts_enabled: true, batch_window_minutes: 2, default_prep_minutes: 10,
}

let mockOrders: KitchenOrder[] = [
  {
    id: 'kitchen-mock-1', order_number: 'ORD-0042', status: 'accepted', order_type: 'dine_in', table_number: 5,
    customer_name: 'Sara', notes: '', estimated_time: null, ready_at: null,
    created_at: minutesAgo(3), accepted_at: minutesAgo(3), preparing_at: null, ready_since: null,
    items: [{ name: 'Kebab', quantity: 2, notes: 'no onion', extras: ['Extra bread'] }, { name: 'Tea', quantity: 1, notes: '', extras: [] }],
  },
  {
    id: 'kitchen-mock-2', order_number: 'ORD-0041', status: 'preparing', order_type: 'pickup', table_number: null,
    customer_name: 'Ali R.', notes: '', estimated_time: 15, ready_at: null,
    created_at: minutesAgo(12), accepted_at: minutesAgo(11), preparing_at: minutesAgo(9), ready_since: null,
    items: [{ name: 'Pizza', quantity: 1, notes: '', extras: [] }],
  },
]

export const kitchenService = {
  async queue(tenantId: string, branchId: string): Promise<KitchenQueue> {
    if (USE_MOCK) {
      return {
        branch_id: branchId, time_zone: '', server_time: new Date().toISOString(), pending_count: 1,
        settings: mockSettings, batches: [],
        orders: mockOrders.map((o) => ({ ...o })),
      }
    }
    const { data } = await api.get<KitchenQueue>(ENDPOINTS.ORDERS.KITCHEN_QUEUE(tenantId, branchId))
    return data
  },

  /** Start an order (accepted → preparing) or mark it ready (preparing → ready). */
  /** Start, finish or reset dishes (one, or every line of a batch). */
  async itemStep(tenantId: string, branchId: string, itemIds: string[], step: KitchenItemStep): Promise<KitchenQueue> {
    if (USE_MOCK) {
      const now = new Date().toISOString()
      mockOrders = mockOrders.map((o) => ({
        ...o,
        items: o.items.map((it) => !it.id || !itemIds.includes(it.id) ? it : {
          ...it,
          started_at: step === 'reset' ? null : it.started_at ?? now,
          done_at: step === 'ready' ? it.done_at ?? now : step === 'reset' ? null : it.done_at ?? null,
          start_by: step === 'reset' ? now : null,
        }),
      }))
      return this.queue(tenantId, branchId)
    }
    const { data } = await api.post<KitchenQueue>(ENDPOINTS.ORDERS.KITCHEN_ITEMS(tenantId, branchId), {
      item_ids: itemIds.map(Number),
      step,
    })
    return data
  },

  async updateSettings(tenantId: string, branchId: string, patch: Partial<KitchenSettings>): Promise<KitchenSettings> {
    if (USE_MOCK) {
      mockSettings = { ...mockSettings, ...patch }
      return mockSettings
    }
    const { data } = await api.patch<KitchenSettings>(ENDPOINTS.ORDERS.KITCHEN_SETTINGS(tenantId, branchId), patch)
    return data
  },

  async step(orderId: string, status: KitchenOrderStatus): Promise<void> {
    if (USE_MOCK) {
      const now = new Date().toISOString()
      mockOrders = mockOrders.map((o) => o.id !== orderId ? o : {
        ...o, status, ...(status === 'preparing' ? { preparing_at: now } : {}), ...(status === 'ready' ? { ready_since: now } : {}),
      })
      return
    }
    await api.patch(ENDPOINTS.ORDERS.STATUS(orderId), { status })
  },
}
