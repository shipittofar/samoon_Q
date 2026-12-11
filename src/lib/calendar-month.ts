/**
 * Month grids for a date picker in any calendar the locale uses — Persian
 * for `fa`, Gregorian for the rest — built on `Intl` alone.
 *
 * Every day is still a Gregorian `YYYY-MM-DD` string (what the API stores
 * and sends); only how days are grouped into months and labelled follows
 * the locale's calendar.
 */
import { formatCalendarDay } from './datetime'

export interface CalendarParts {
  year: number
  month: number
  day: number
}

const DAY_MS = 86_400_000

function utc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12))
}

function isoOf(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function isIsoDay(value: string | null | undefined): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(utc(value).getTime())
}

export function addDays(iso: string, days: number): string {
  return isoOf(new Date(utc(iso).getTime() + days * DAY_MS))
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(iso: string): number {
  return utc(iso).getUTCDay()
}

/** The calendar the locale writes dates in, e.g. `persian` for fa, `gregory` for en. */
export function calendarOf(locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale).resolvedOptions().calendar || 'gregory'
  } catch {
    return 'gregory'
  }
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>()

/** Year, month and day of a Gregorian day in another calendar. */
export function partsIn(iso: string, calendar: string): CalendarParts {
  let f = partsFormatters.get(calendar)
  if (!f) {
    f = new Intl.DateTimeFormat('en-u-nu-latn', { calendar, timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' })
    partsFormatters.set(calendar, f)
  }
  const parts = f.formatToParts(utc(iso))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? NaN)
  const year = get('year')
  return { year: Number.isNaN(year) ? get('relatedYear') : year, month: get('month'), day: get('day') }
}

/** First day of the month (in `calendar`) that `iso` falls in. */
export function monthStart(iso: string, calendar: string): string {
  return addDays(iso, 1 - partsIn(iso, calendar).day)
}

/** First day of the month `delta` months away. Months never run past 31 days. */
export function shiftMonth(iso: string, calendar: string, delta: number): string {
  let start = monthStart(iso, calendar)
  for (let i = 0; i < Math.abs(delta); i++) {
    start = monthStart(addDays(start, delta > 0 ? 31 : -1), calendar)
  }
  return start
}

/** Every day of that month, in order. */
export function daysOfMonth(iso: string, calendar: string): string[] {
  const start = monthStart(iso, calendar)
  const days = [start]
  for (let d = addDays(start, 1); partsIn(d, calendar).day !== 1; d = addDays(d, 1)) days.push(d)
  return days
}

/** The month as weeks starting on `weekStart` (0 = Sunday); cells outside the month are null. */
export function monthGrid(iso: string, calendar: string, weekStart: number): Array<Array<string | null>> {
  const days = daysOfMonth(iso, calendar)
  const lead = (weekdayOf(days[0]) - weekStart + 7) % 7
  const cells: Array<string | null> = [...Array<null>(lead).fill(null), ...days]
  while (cells.length % 7) cells.push(null)
  const weeks: Array<Array<string | null>> = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** First day of the week for a locale (0 = Sunday … 6 = Saturday). */
export function weekStartOf(locale: string): number {
  try {
    const loc = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number }
      weekInfo?: { firstDay: number }
    }
    const info = loc.getWeekInfo?.() ?? loc.weekInfo
    if (info?.firstDay) return info.firstDay % 7
  } catch {
    // fall through to the table below
  }
  const lang = locale.split('-')[0]
  if (lang === 'fa' || lang === 'ar') return 6
  if (lang === 'en' || lang === 'zh') return 0
  return 1
}

/** Short weekday names in display order, e.g. ش ی د … for fa. */
export function weekdayNames(locale: string, weekStart: number, width: 'narrow' | 'short' = 'short'): string[] {
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => formatCalendarDay(addDays('2023-01-01', (weekStart + i) % 7), locale, { weekday: width }))
}

export function dayNumberLabel(iso: string, locale: string): string {
  return formatCalendarDay(iso, locale, { day: 'numeric' })
}

export function monthLabel(iso: string, locale: string): string {
  return formatCalendarDay(iso, locale, 'monthYear')
}
