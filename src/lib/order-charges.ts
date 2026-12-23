import type { BranchCheckout } from '@/types/branch'

function percentOf(subtotal: number, percentage: string | number | null | undefined): number {
  const rate = Number(percentage ?? 0)
  return Number.isFinite(rate) ? Math.round(subtotal * rate) / 100 : 0
}

/**
 * What the backend adds to a subtotal (orders_bll._apply_totals): the
 * business's tax, and its service charge on dine-in orders only. Both are 0
 * until the business sets them.
 */
export function orderCharges(
  subtotal: number,
  checkout: BranchCheckout | null | undefined,
  orderType?: string,
): { tax: number; serviceCharge: number } {
  return {
    tax: percentOf(subtotal, checkout?.charges?.taxPercentage),
    serviceCharge: orderType === 'dine_in' ? percentOf(subtotal, checkout?.charges?.serviceChargePercentage) : 0,
  }
}
