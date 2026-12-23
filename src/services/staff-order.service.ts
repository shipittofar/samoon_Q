import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { menuService } from './menu.service'
import { normalizeOrder } from '@/lib/order-normalizers'
import { forgetIdempotencyKey, idempotencyKeyFor } from '@/lib/idempotency'
import type { MenuItem, Order, RefundReason } from '@/types'

/** One line of a staff order: an item, how many, its extras and a note for the kitchen. */
export interface StaffOrderLine {
  menu_item_id: string
  quantity: number
  extras?: string[]
  notes?: string
}

export interface TakeOrderPayload {
  order_type: 'dine_in' | 'pickup'
  table_number?: number | null
  payment_method: 'cash' | 'card'
  /** Paid already (needs payments.process). */
  paid?: boolean
  /** An account found by phone; otherwise guest_name for a walk-in. */
  customer_id?: string | null
  guest_name?: string
  notes?: string
  items: StaffOrderLine[]
}

export interface OrderPaymentInput {
  method: 'cash' | 'card'
  amount: string
  /** Tracking number of the card terminal, if any. */
  reference?: string
}

export interface OrderRefundInput {
  reason: RefundReason
  note?: string
  /** Lines given back; or an amount; neither = everything still paid. */
  items?: { item_id: number; quantity: number }[]
  amount?: string
  /** How money taken in person goes back (wallet money always returns to the wallet). */
  method?: 'cash' | 'card'
}

/** POST `body` once: a repeat of the same content carries the same key. */
async function postOnce<T>(url: string, scope: string, body: object): Promise<T> {
  const { data } = await api.post<T>(url, { ...body, idempotency_key: idempotencyKeyFor(scope, body) })
  forgetIdempotencyKey(scope)
  return data
}

export interface FoundCustomer {
  id: string
  name: string
}

/** Orders a waiter or cashier takes in the console from the branch's own menu. */
export const staffOrderService = {
  /** Every orderable item on the branch's menu (all pages). */
  async getBranchMenu(branchId: string): Promise<MenuItem[]> {
    const all: MenuItem[] = []
    for (let page = 1; page <= 20; page++) {
      const res = await menuService.getItems(branchId, { page, page_size: 100 })
      all.push(...res.results)
      if (!res.next) break
    }
    return all
  },

  async takeOrder(tenantId: string, branchId: string, payload: TakeOrderPayload): Promise<Order> {
    return normalizeOrder(await postOnce(ENDPOINTS.ORDERS.STAFF_TAKE(tenantId, branchId), `take:${branchId}`, payload))
  },

  async findCustomer(tenantId: string, branchId: string, phone: string): Promise<FoundCustomer | null> {
    const { data } = await api.get<{ customer: FoundCustomer | null }>(
      ENDPOINTS.ORDERS.STAFF_FIND_CUSTOMER(tenantId, branchId),
      { params: { phone } },
    )
    return data.customer
  },

  async addItems(orderId: string, items: StaffOrderLine[]): Promise<Order> {
    return normalizeOrder(await postOnce(ENDPOINTS.ORDERS.STAFF_ADD_ITEMS(orderId), `items:${orderId}`, { items }))
  },

  async markPaid(orderId: string, paymentMethod?: 'cash' | 'card'): Promise<Order> {
    const { data } = await api.post<Order>(
      ENDPOINTS.ORDERS.STAFF_PAID(orderId),
      paymentMethod ? { payment_method: paymentMethod } : {},
    )
    return normalizeOrder(data)
  },

  /** One or more payments taken in person (e.g. part cash, part card). */
  async addPayments(orderId: string, payments: OrderPaymentInput[]): Promise<Order> {
    return normalizeOrder(await postOnce(ENDPOINTS.ORDERS.STAFF_PAYMENTS(orderId), `pay:${orderId}`, { payments }))
  },

  /** What a refund would give back, worked out by the server. */
  async previewRefund(orderId: string, input: OrderRefundInput): Promise<number> {
    const { data } = await api.post<{ amount: string }>(ENDPOINTS.ORDERS.STAFF_REFUNDS(orderId), { ...input, preview: true })
    return Number(data.amount)
  },

  async refund(orderId: string, input: OrderRefundInput): Promise<Order> {
    return normalizeOrder(await postOnce(ENDPOINTS.ORDERS.STAFF_REFUNDS(orderId), `refund:${orderId}`, input))
  },
}
