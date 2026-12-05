import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { menuService } from './menu.service'
import { normalizeOrder } from '@/lib/order-normalizers'
import type { MenuItem, Order } from '@/types'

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
    const { data } = await api.post<Order>(ENDPOINTS.ORDERS.STAFF_TAKE(tenantId, branchId), payload)
    return normalizeOrder(data)
  },

  async findCustomer(tenantId: string, branchId: string, phone: string): Promise<FoundCustomer | null> {
    const { data } = await api.get<{ customer: FoundCustomer | null }>(
      ENDPOINTS.ORDERS.STAFF_FIND_CUSTOMER(tenantId, branchId),
      { params: { phone } },
    )
    return data.customer
  },

  async addItems(orderId: string, items: StaffOrderLine[]): Promise<Order> {
    const { data } = await api.post<Order>(ENDPOINTS.ORDERS.STAFF_ADD_ITEMS(orderId), { items })
    return normalizeOrder(data)
  },

  async markPaid(orderId: string, paymentMethod?: 'cash' | 'card'): Promise<Order> {
    const { data } = await api.post<Order>(
      ENDPOINTS.ORDERS.STAFF_PAID(orderId),
      paymentMethod ? { payment_method: paymentMethod } : {},
    )
    return normalizeOrder(data)
  },
}
