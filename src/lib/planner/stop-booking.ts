/**
 * Helpers for booking at a day-route stop: the slot that fits the arrival,
 * and the moment an order should be ready.
 */
import { formatClock, parseClock } from './plan'

/** yyyy-mm-dd in the device's calendar. */
export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The first slot at or after the arrival; else the latest one before it; null when there are none. */
export function slotForArrival(slots: readonly string[] | undefined, arriveMin: number): string | null {
  if (!slots?.length) return null
  const sorted = [...slots].sort((a, b) => (parseClock(a) ?? 0) - (parseClock(b) ?? 0))
  return sorted.find((s) => (parseClock(s) ?? 0) >= arriveMin) ?? sorted[sorted.length - 1]!
}

/** Minutes past midnight → "HH:MM" on today's clock (plans may run past midnight). */
export function arrivalClock(arriveMin: number): string {
  return formatClock(arriveMin)
}

/**
 * When the order should be ready: the arrival today, or null ("as soon as
 * possible") when the arrival is already near or past.
 */
export function readyAtFor(arriveMin: number, now: Date = new Date(), leadMin = 10): Date | null {
  const at = new Date(now)
  at.setHours(0, 0, 0, 0)
  at.setMinutes(arriveMin)
  return at.getTime() - now.getTime() >= leadMin * 60_000 ? at : null
}
