/**
 * Opening hours of every branch, edited together on the business edit page.
 * Only changed branches are saved, and only their `businessHours`.
 */
import type { Branch, BranchBusinessHours } from '@/types/branch'

export type Weekday = BranchBusinessHours['day']

/** Saturday first in Persian, Monday first elsewhere. */
export function weekFor(locale: string): Weekday[] {
  const week: Weekday[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  return locale === 'fa' ? [...week.slice(5), ...week.slice(0, 5)] : week
}

const DAYS = weekFor('en')
const DEFAULT_OPEN = '09:00'
const DEFAULT_CLOSE = '22:00'

/** First hours for a branch that has none. */
export function starterHours(): BranchBusinessHours[] {
  return DAYS.map((day) => ({ day, open: DEFAULT_OPEN, close: DEFAULT_CLOSE, isClosed: false }))
}

/**
 * The saved week, one row per day; [] when the branch has no hours yet. A day
 * the server does not list counts as closed everywhere else, so it is closed here.
 */
export function savedHours(branch: Pick<Branch, 'businessHours'>): BranchBusinessHours[] {
  const saved = branch.businessHours ?? []
  if (saved.length === 0) return []
  return DAYS.map((day) => {
    const row = saved.find((h) => h.day === day)
    return {
      day,
      open: row?.open?.slice(0, 5) || DEFAULT_OPEN,
      close: row?.close?.slice(0, 5) || DEFAULT_CLOSE,
      isClosed: row ? row.isClosed : true,
    }
  })
}

export function sameHours(a: BranchBusinessHours[], b: BranchBusinessHours[]): boolean {
  return (
    a.length === b.length &&
    a.every((h, i) => h.isClosed === b[i].isClosed && (h.isClosed || (h.open === b[i].open && h.close === b[i].close)))
  )
}

/**
 * Same rule as the branch form: an open day needs both times. Closing at or
 * before the opening time is fine: it means after midnight (18:00–02:00), or
 * open around the clock when both are the same; the server reads them so too.
 */
export function wrongDays(hours: BranchBusinessHours[]): Weekday[] {
  return hours.filter((h) => !h.isClosed && (!h.open || !h.close)).map((h) => h.day)
}

/**
 * What to tell the owner about a day's times, so they read them as the guests
 * will get them: closing after midnight, open around the clock, or 12:00
 * meaning noon (a common slip for midnight, which is 00:00).
 */
export function hoursNote(h: BranchBusinessHours): 'nextDay' | 'allDay' | 'noon' | null {
  if (h.isClosed || !h.open || !h.close) return null
  if (h.open === h.close) return 'allDay'
  if (h.close < h.open) return 'nextDay'
  if (h.close.startsWith('12:')) return 'noon'
  return null
}
