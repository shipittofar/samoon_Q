/**
 * The times of one day at a branch, each with whether it can still be booked
 * (GET /reservations/available-slots/?detail=1).
 */

/** available: bookable; full: booked up for this party; past: too soon to book. */
export type DaySlotStatus = 'available' | 'full' | 'past'

export interface DaySlot {
  time: string
  status: DaySlotStatus
}

const STATUSES: readonly DaySlotStatus[] = ['available', 'full', 'past']

/**
 * Accepts the detailed answer and the older plain list of free times (a
 * server not yet updated), so booking keeps working during a deploy.
 */
export function normalizeDaySlots(data: unknown): DaySlot[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((row): DaySlot[] => {
    if (typeof row === 'string') return [{ time: row, status: 'available' }]
    if (row && typeof row === 'object' && typeof (row as DaySlot).time === 'string') {
      const status = (row as DaySlot).status
      return [{ time: (row as DaySlot).time, status: STATUSES.includes(status) ? status : 'full' }]
    }
    return []
  })
}

/** Only the times that can be booked. */
export function freeSlotTimes(slots: DaySlot[]): string[] {
  return slots.filter((s) => s.status === 'available').map((s) => s.time)
}

export type SlotPeriod = 'morning' | 'lunch' | 'afternoon' | 'dinner'
export const SLOT_PERIODS: SlotPeriod[] = ['morning', 'lunch', 'afternoon', 'dinner']

/** The part of the day a time falls in, for grouping times on the booking page. Past midnight counts as dinner. */
export function slotPeriod(time: string): SlotPeriod {
  const hour = Number(time.slice(0, 2))
  if (hour >= 5 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 16) return 'lunch'
  if (hour >= 16 && hour < 19) return 'afternoon'
  return 'dinner'
}

/** Times grouped by part of the day, in day order, leaving out empty parts. */
export function slotsByPeriod(slots: DaySlot[]): Array<{ period: SlotPeriod; slots: DaySlot[] }> {
  return SLOT_PERIODS
    .map((period) => ({ period, slots: slots.filter((s) => slotPeriod(s.time) === period) }))
    .filter((g) => g.slots.length > 0)
}
