/**
 * Dates and times — the one place the app turns a moment into text.
 *
 * Calendar comes from the locale: `fa` renders the Persian (Solar Hijri)
 * calendar with Persian digits, every other language the Gregorian one —
 * `Intl` already does this, so no calendar library is needed.
 *
 * Time zone comes from the viewer's device (saved in the `samoon-tz`
 * cookie so the server renders the same text), falling back to the
 * language's default zone on a first visit.
 *
 * Two kinds of value:
 * - a moment (ISO timestamp, Date, epoch ms) → `formatDateTime`, shown in
 *   the viewer's time zone;
 * - a calendar day or wall-clock time that is already local to a place
 *   (`YYYY-MM-DD`, `HH:MM`, e.g. a reservation's day and time at its
 *   branch) → `formatCalendarDay` / `formatClock`, shown exactly as given,
 *   never shifted by a time zone.
 */

export const TIME_ZONE_COOKIE = 'samoon-tz'

export type DatePreset =
  | 'date' // ۲۰ آذر ۱۴۰۵ · Dec 11, 2026
  | 'dateShort' // ۱۴۰۵/۹/۲۰ · 12/11/26
  | 'dateLong' // ۲۰ آذر ۱۴۰۵ · December 11, 2026
  | 'dateFull' // جمعه ۲۰ آذر ۱۴۰۵ · Friday, December 11, 2026
  | 'weekdayDay' // جمعه ۲۰ · Fri 11
  | 'monthYear' // آذر ۱۴۰۵ · December 2026
  | 'monthYearShort'
  | 'time' // ۱۳:۳۰ · 13:30
  | 'timeSeconds'
  | 'dateTime' // ۲۰ آذر ۱۴۰۵، ۱۳:۳۰ · Dec 11, 2026, 13:30

const PRESETS: Record<DatePreset, Intl.DateTimeFormatOptions> = {
  date: { dateStyle: 'medium' },
  dateShort: { dateStyle: 'short' },
  dateLong: { dateStyle: 'long' },
  dateFull: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
  weekdayDay: { weekday: 'short', day: 'numeric' },
  monthYear: { month: 'long', year: 'numeric' },
  monthYearShort: { month: 'short', year: 'numeric' },
  // 24-hour clock everywhere, as the platform's language settings default to (hourCycle h23).
  time: { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  timeSeconds: { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' },
  dateTime: { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' },
}

export type DateFormat = DatePreset | Intl.DateTimeFormatOptions

export interface DateTimeContext {
  locale: string
  /** IANA zone; omitted means the runtime's own zone. */
  timeZone?: string
}

export type DateInput = Date | number | string | null | undefined

function optionsFor(format: DateFormat): Intl.DateTimeFormatOptions {
  return typeof format === 'string' ? PRESETS[format] : format
}

const formatterCache = new Map<string, Intl.DateTimeFormat>()

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`
  let f = formatterCache.get(key)
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, options)
    } catch {
      // Unknown locale or zone — keep the text, drop the bad part.
      const rest = { ...options }
      delete rest.timeZone
      f = new Intl.DateTimeFormat('en', rest)
    }
    formatterCache.set(key, f)
  }
  return f
}

export function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** A moment in the viewer's time zone. Returns '' for an empty or invalid value. */
export function formatDateTime(value: DateInput, ctx: DateTimeContext, format: DateFormat = 'dateTime'): string {
  const d = toDate(value)
  if (!d) return ''
  const options = optionsFor(format)
  return render(d, ctx.locale, ctx.timeZone && !options.timeZone ? { ...options, timeZone: ctx.timeZone } : options, format)
}

/** `YYYY-MM-DD` (or a longer ISO string — only its day is used) as that very day, in the locale's calendar. */
export function formatCalendarDay(day: string | null | undefined, locale: string, format: DateFormat = 'date'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? '')
  if (!m) return ''
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
  return render(d, locale, { ...optionsFor(format), timeZone: 'UTC' }, format)
}

/**
 * ICU's Persian patterns put the year first for a few styles
 * ("۱۴۰۵ آذر ۲۰, جمعه"); Persian readers expect "جمعه ۲۰ آذر ۱۴۰۵".
 * Those presets are built from the date's parts instead.
 */
const PERSIAN_ORDER: Partial<Record<DatePreset, Array<'weekday' | 'day' | 'month' | 'year'>>> = {
  dateFull: ['weekday', 'day', 'month', 'year'],
  monthYear: ['month', 'year'],
  weekdayDay: ['weekday', 'day'],
}

function render(d: Date, locale: string, options: Intl.DateTimeFormatOptions, format: DateFormat): string {
  const order = typeof format === 'string' && locale.split('-')[0] === 'fa' ? PERSIAN_ORDER[format] : undefined
  if (!order) return formatter(locale, options).format(d)
  const parts = formatter(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: options.timeZone }).formatToParts(d)
  return order.map((type) => parts.find((p) => p.type === type)?.value ?? '').filter(Boolean).join(' ')
}

/** `HH:MM` or `HH:MM:SS` wall-clock time with the locale's digits and hour cycle. */
export function formatClock(clock: string | null | undefined, locale: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(clock ?? '')
  if (!m) return clock ?? ''
  const d = new Date(Date.UTC(2000, 0, 1, Number(m[1]), Number(m[2])))
  return formatter(locale, { ...PRESETS.time, timeZone: 'UTC' }).format(d)
}

const RELATIVE_STEPS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
]

/** "5 minutes ago" / "۵ دقیقه پیش"; past a week, the date itself. */
export function formatRelative(value: DateInput, ctx: DateTimeContext, now: number = Date.now()): string {
  const d = toDate(value)
  if (!d) return ''
  let amount = Math.round((d.getTime() - now) / 1000)
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(amount) < size) {
      return new Intl.RelativeTimeFormat(ctx.locale, { numeric: 'auto' }).format(unit === 'second' ? 0 : amount, unit)
    }
    amount = Math.round(amount / size)
  }
  return formatDateTime(d, ctx, 'date')
}

/** The `YYYY-MM-DD` a moment falls on in a time zone (the runtime's own when omitted). */
export function calendarDayOf(value: DateInput, timeZone?: string): string {
  const d = toDate(value)
  return d ? todayIn(timeZone, d) : ''
}

/** Today's `YYYY-MM-DD` in a time zone (the runtime's own when omitted). */
export function todayIn(timeZone?: string, now: Date = new Date()): string {
  const parts = formatter('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', ...(timeZone ? { timeZone } : {}) }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function isValidTimeZone(name: string | null | undefined): name is string {
  if (!name || name.length > 64) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: name })
    return true
  } catch {
    return false
  }
}

/** The device's IANA zone, or undefined where the runtime cannot tell. */
export function deviceTimeZone(): string | undefined {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return isValidTimeZone(zone) ? zone : undefined
  } catch {
    return undefined
  }
}

/** The zone to render with: the device's (from its cookie) if valid, else the language's default. */
export function resolveTimeZone(cookieZone: string | null | undefined, languageDefault: string | undefined): string {
  if (isValidTimeZone(cookieZone)) return cookieZone
  return isValidTimeZone(languageDefault) ? languageDefault : 'UTC'
}

/**
 * The platform's business zone (backend BUSINESS_TIME_ZONE): where a branch
 * with no zone of its own is taken to be.
 */
export const PLATFORM_TIME_ZONE = isValidTimeZone(process.env.NEXT_PUBLIC_BUSINESS_TIME_ZONE)
  ? process.env.NEXT_PUBLIC_BUSINESS_TIME_ZONE
  : 'Asia/Tehran'

/**
 * A branch's zone, read the way the backend reads it (reservations
 * `branch_zone`): "UTC" is the untouched model default, not a place, so it
 * — like a missing or unknown zone — means the platform's zone.
 */
export function branchTimeZone(zone: string | null | undefined): string {
  const name = zone?.trim()
  return name && name !== 'UTC' && isValidTimeZone(name) ? name : PLATFORM_TIME_ZONE
}

export interface WallClock {
  /** `YYYY-MM-DD` there. */
  date: string
  /** 0 = Sunday … 6 = Saturday, there. */
  weekday: number
  /** Minutes since midnight there. */
  minutes: number
}

/** What the calendar and the clock on the wall say in a time zone at a moment. */
export function wallClockIn(timeZone: string, now: Date = new Date()): WallClock {
  const parts = formatter('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'))
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    weekday,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  }
}
