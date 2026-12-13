import { describe, expect, it } from 'vitest'
import {
  calendarDayOf,
  formatCalendarDay,
  formatClock,
  formatDateTime,
  formatRelative,
  branchTimeZone,
  isValidTimeZone,
  todayIn,
} from '@/lib/datetime'

// 2026-12-11 10:00 UTC = 13:30 in Tehran, 11:00 in Rome.
const MOMENT = '2026-12-11T10:00:00Z'

describe('formatDateTime', () => {
  it('uses the Persian calendar and digits for fa', () => {
    const text = formatDateTime(MOMENT, { locale: 'fa', timeZone: 'Asia/Tehran' }, 'dateLong')
    expect(text).toContain('۱۴۰۵')
    expect(text).toContain('آذر')
    expect(text).toContain('۲۰')
  })

  it('uses the Gregorian calendar for en and ar', () => {
    expect(formatDateTime(MOMENT, { locale: 'en', timeZone: 'UTC' }, 'dateLong')).toBe('December 11, 2026')
    expect(formatDateTime(MOMENT, { locale: 'ar', timeZone: 'UTC' }, { year: 'numeric', numberingSystem: 'latn' })).toContain('2026')
  })

  it('shows the moment in the given time zone', () => {
    expect(formatDateTime(MOMENT, { locale: 'en-GB', timeZone: 'Asia/Tehran' }, 'time')).toBe('13:30')
    expect(formatDateTime(MOMENT, { locale: 'en-GB', timeZone: 'Europe/Rome' }, 'time')).toBe('11:00')
    expect(formatDateTime(MOMENT, { locale: 'fa', timeZone: 'Asia/Tehran' }, 'time')).toBe('۱۳:۳۰')
  })

  it('uses a 24-hour clock in every language', () => {
    expect(formatDateTime(MOMENT, { locale: 'en', timeZone: 'Asia/Tehran' }, 'time')).toBe('13:30')
    expect(formatDateTime(MOMENT, { locale: 'en', timeZone: 'Asia/Tehran' }, 'dateTime')).toBe('Dec 11, 2026, 13:30')
    expect(formatClock('07:05', 'en')).toBe('07:05')
  })

  it('returns an empty string for missing or invalid values', () => {
    expect(formatDateTime(null, { locale: 'en' })).toBe('')
    expect(formatDateTime('', { locale: 'en' })).toBe('')
    expect(formatDateTime('not a date', { locale: 'en' })).toBe('')
  })
})

describe('formatCalendarDay', () => {
  it('never shifts the day, whatever the zone', () => {
    expect(formatCalendarDay('2026-12-11', 'en', 'dateLong')).toBe('December 11, 2026')
    expect(formatCalendarDay('2026-12-11T00:00', 'en', 'dateLong')).toBe('December 11, 2026')
  })

  it('renders the Persian day and weekday for fa', () => {
    const text = formatCalendarDay('2026-12-11', 'fa', 'dateFull')
    expect(text).toContain('جمعه')
    expect(text).toContain('آذر')
  })

  it('writes Persian dates in Persian reading order', () => {
    expect(formatCalendarDay('2026-12-11', 'fa', 'dateFull')).toBe('جمعه ۲۰ آذر ۱۴۰۵')
    expect(formatCalendarDay('2026-12-11', 'fa', 'monthYear')).toBe('آذر ۱۴۰۵')
    expect(formatCalendarDay('2026-12-11', 'fa', 'weekdayDay')).toBe('جمعه ۲۰')
    expect(formatCalendarDay('2026-12-11', 'en', 'dateFull')).toBe('Friday, December 11, 2026')
  })

  it('returns an empty string for a non-day value', () => {
    expect(formatCalendarDay('', 'en')).toBe('')
    expect(formatCalendarDay(undefined, 'en')).toBe('')
  })
})

describe('formatClock', () => {
  it('keeps the wall-clock time and localizes digits', () => {
    expect(formatClock('19:30', 'en-GB')).toBe('19:30')
    expect(formatClock('19:30:00', 'fa')).toBe('۱۹:۳۰')
  })

  it('passes unknown text through', () => {
    expect(formatClock('soon', 'en')).toBe('soon')
  })
})

describe('formatRelative', () => {
  const now = Date.parse(MOMENT)
  it('says minutes and hours ago in the locale', () => {
    expect(formatRelative(now - 5 * 60_000, { locale: 'en' }, now)).toBe('5 minutes ago')
    expect(formatRelative(now - 3 * 3_600_000, { locale: 'en' }, now)).toBe('3 hours ago')
    expect(formatRelative(now - 10_000, { locale: 'en' }, now)).toBe('now')
  })

  it('falls back to the date past a week', () => {
    expect(formatRelative(now - 10 * 86_400_000, { locale: 'en', timeZone: 'UTC' }, now)).toBe('Dec 1, 2026')
  })
})

describe('days and zones', () => {
  it('finds the calendar day of a moment in a zone', () => {
    // 22:00 UTC on the 11th is already the 12th in Tehran.
    expect(calendarDayOf('2026-12-11T22:00:00Z', 'UTC')).toBe('2026-12-11')
    expect(calendarDayOf('2026-12-11T22:00:00Z', 'Asia/Tehran')).toBe('2026-12-12')
    expect(todayIn('Asia/Tehran', new Date('2026-12-11T22:00:00Z'))).toBe('2026-12-12')
  })

  it('knows a real zone from a made-up one', () => {
    expect(isValidTimeZone('Asia/Tehran')).toBe(true)
    expect(isValidTimeZone('Mars/Base')).toBe(false)
  })

  it("shows a branch's moment on the branch's clock, wherever the reader is", () => {
    // 15:30 UTC: 19:00 in Tehran, 19:30 in Dubai — never the reader's device time.
    const at = '2026-12-11T15:30:00Z'
    expect(formatDateTime(at, { locale: 'fa', timeZone: branchTimeZone('UTC') }, 'time')).toBe('۱۹:۰۰')
    expect(formatDateTime(at, { locale: 'en', timeZone: branchTimeZone('Asia/Dubai') }, 'time')).toBe('19:30')
  })
})
