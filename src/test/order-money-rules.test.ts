/**
 * The checkout must ask the backend's real routes, in the backend's shape, and
 * show the amount the backend will charge (orders_bll).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_USE_MOCK = 'false'
})
const post = vi.hoisted(() => vi.fn())
vi.mock('@/services/axios.instance', () => ({ default: { post, get: vi.fn() } }))

import { orderCharges } from '@/lib/order-charges'
import { buildBranchCheckout } from '@/lib/branch-checkout'
import { orderService } from '@/services/order.service'
import { serviceabilityService } from '@/services/serviceability.service'
import { useCartStore } from '@/stores'
import type { MenuItem } from '@/types'

const checkout = { ...buildBranchCheckout(), charges: { taxPercentage: '10.00', serviceChargePercentage: '5.00' } }

beforeEach(() => post.mockReset())

describe('delivery check', () => {
  const wire = {
    serviceable: true, delivery_zone: 'branch:b1', assigned_branch: { id: 'b1', name: 'North' }, delivery_fee: '2.50',
    estimated_delivery_time: 30, distance: 1.4, minimum_order: '50000.00', currency: 'IRT', reason: null,
  }

  it('reads the answer for a saved address', async () => {
    post.mockResolvedValue({ data: wire })
    const result = await serviceabilityService.check({ branch_id: 'b1', address_id: 'a1' })
    expect(post).toHaveBeenCalledWith('/users/addresses/check-serviceability/', { branch_id: 'b1', address_id: 'a1' })
    expect(result).toMatchObject({ deliverable: true, eta_minutes: 30, minimum_order: 50000, branch: { name: 'North', distance_km: 1.4 } })
    // A placeholder the order is not charged: never shown.
    expect(result.delivery_fee).toBeUndefined()
  })

  it('sends a one-off address without empty fields', async () => {
    post.mockResolvedValue({ data: { ...wire, serviceable: false, reason: 'Outside' } })
    const result = await serviceabilityService.check({
      branch_id: 'b1',
      delivery_address: { street: 'S', city: 'C', unit: null, floor: '', latitude: 35.7, longitude: 51.4 },
      latitude: 35.7,
      longitude: 51.4,
    })
    expect(post.mock.calls[0][1]).toEqual({
      branch_id: 'b1', delivery_address: { street: 'S', city: 'C', latitude: 35.7, longitude: 51.4 },
    })
    expect(result).toMatchObject({ deliverable: false, reason: 'Outside' })
  })
})

describe('order request', () => {
  const base = { branch_id: 'b1', items: [], order_type: 'delivery' as const, payment_method: 'cash' as const }
  /** What was sent, without the (optional) once-only key: the rest is the contract as it always was. */
  const sent = (call: number) => {
    const [url, { idempotency_key, ...body }] = post.mock.calls[call]
    expect(idempotency_key).toEqual(expect.stringMatching(/.{8,}/))
    return [url, body]
  }

  it('puts a saved address and its changes inside delivery_address', async () => {
    post.mockResolvedValue({ data: { id: 'o1', items: [] } })
    await orderService.createOrder({ ...base, address_id: 'a1', delivery_address_override: { unit: '7', floor: null } })
    expect(sent(0)).toEqual(['/orders/', { ...base, delivery_address: { address_id: 'a1', unit: '7' } }])
  })

  it('drops empty fields of a one-off address and leaves other orders alone', async () => {
    post.mockResolvedValue({ data: { id: 'o1', items: [] } })
    await orderService.createOrder({ ...base, delivery_address: { street: 'S', city: 'C', phone: null } })
    expect(sent(0)[1]).toEqual({ ...base, delivery_address: { street: 'S', city: 'C' } })
    await orderService.createOrder({ ...base, order_type: 'pickup' })
    expect(sent(1)[1]).toEqual({ ...base, order_type: 'pickup' })
  })
})

describe('tax and service charge', () => {
  it('uses the percentages of the business; service on dine-in only', () => {
    expect(orderCharges(10000, checkout, 'pickup')).toEqual({ tax: 1000, serviceCharge: 0 })
    expect(orderCharges(10000, checkout, 'dine_in')).toEqual({ tax: 1000, serviceCharge: 500 })
    expect(orderCharges(10000, undefined, 'dine_in')).toEqual({ tax: 0, serviceCharge: 0 })
    expect(orderCharges(33.33, checkout)).toEqual({ tax: 3.33, serviceCharge: 0 })
  })

  it('a saved cart takes the settings its branch has now', () => {
    const cart = useCartStore.getState()
    cart.clearCart()
    cart.addItem({ id: 'i1', branch_id: 'b1', name: 'Tea', price: 10000 } as MenuItem, 1, [], undefined, { branchId: 'b1', tenantId: 't1' })
    expect(useCartStore.getState().getTotal()).toBe(10000)
    cart.refreshBranch('other', { checkout })
    expect(useCartStore.getState().getTotal()).toBe(10000)
    cart.refreshBranch('b1', { checkout, currency: 'IRT' })
    expect(useCartStore.getState().getTotal('pickup')).toBe(11000)
    expect(useCartStore.getState().getTotal('dine_in')).toBe(11500)
    const before = useCartStore.getState().ownership
    cart.refreshBranch('b1', { checkout: { ...checkout }, currency: 'IRT' })
    expect(useCartStore.getState().ownership).toBe(before)
  })
})
