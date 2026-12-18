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

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5))
const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

export interface SlotRules {
  slotMinutes: number
  lastBeforeCloseMinutes: number
  leadMinutes: number
}

/** The server's built-in rules (reservations/services/rules.py BUILT_IN). */
export const BUILT_IN_SLOT_RULES: SlotRules = { slotMinutes: 30, lastBeforeCloseMinutes: 60, leadMinutes: 60 }

/**
 * Every start time of one day from a branch's opening hours, the way the
 * server builds them (reservations/services/slots.py day_slots): one every
 * `slotMinutes` from opening, the last at least `lastBeforeCloseMinutes`
 * before closing; hours that close after midnight carry into the next day;
 * times before now + lead time are past. Used by mock mode, so what it shows
 * matches the branch's hours.
 */
export function slotsFromHours(
  hours: Array<{ day: string; open: string; close: string; isClosed?: boolean }>,
  day: string,
  now: { date: string; minutes: number },
  rules: SlotRules = BUILT_IN_SLOT_RULES,
): Array<{ time: string; status: DaySlotStatus }> {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  const byDay = new Map(hours.map((h) => [h.day, h]))
  const out = new Map<number, DaySlotStatus>()
  // Yesterday's hours may run past midnight into this day (offset -1440).
  for (const [offsetDays, wd] of [[-1, (weekday + 6) % 7], [0, weekday]] as const) {
    const row = byDay.get(WEEKDAYS[wd])
    if (!row || row.isClosed || !row.open || !row.close) continue
    const opens = toMinutes(row.open) + offsetDays * 1440
    let closes = toMinutes(row.close) + offsetDays * 1440
    if (closes <= opens) closes += 1440
    for (let at = opens; at < closes && at + rules.lastBeforeCloseMinutes <= closes; at += rules.slotMinutes) {
      if (at < 0 || at >= 1440) continue
      const past = day < now.date || (day === now.date && at < now.minutes + rules.leadMinutes)
      out.set(at, past ? 'past' : 'available')
    }
  }
  return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([at, status]) => ({ time: toClock(at), status }))
}
