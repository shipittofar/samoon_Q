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
