import { describe, expect, it } from 'vitest'
import {
  addDays,
  calendarOf,
  daysOfMonth,
  monthGrid,
  monthLabel,
  monthStart,
  partsIn,
  shiftMonth,
  weekStartOf,
  weekdayNames,
  weekdayOf,
} from '@/lib/calendar-month'

describe('calendar of a locale', () => {
  it('is Persian for fa and Gregorian for en', () => {
    expect(calendarOf('fa')).toBe('persian')
    expect(calendarOf('en')).toBe('gregory')
  })
})

describe('Persian months', () => {
  it('maps Gregorian days to Persian dates', () => {
    expect(partsIn('2026-12-11', 'persian')).toEqual({ year: 1405, month: 9, day: 20 })
    expect(partsIn('2026-03-21', 'persian')).toEqual({ year: 1405, month: 1, day: 1 })
  })

  it('finds month starts and lengths', () => {
    expect(monthStart('2026-12-11', 'persian')).toBe('2026-11-22') // 1 Azar 1405
    expect(daysOfMonth('2026-12-11', 'persian')).toHaveLength(30) // Azar has 30 days
    expect(daysOfMonth('2026-04-10', 'persian')).toHaveLength(31) // Farvardin has 31
  })

  it('moves across months and years', () => {
    expect(shiftMonth('2026-12-11', 'persian', 1)).toBe('2026-12-22') // 1 Dey
    expect(shiftMonth('2026-12-11', 'persian', -1)).toBe('2026-10-23') // 1 Aban
    const esfand = shiftMonth('2027-03-01', 'persian', 0)
    expect(partsIn(shiftMonth(esfand, 'persian', 1), 'persian')).toEqual({ year: 1406, month: 1, day: 1 })
  })

  it('lays the month out in weeks starting on Saturday', () => {
    const weeks = monthGrid('2026-12-11', 'persian', 6)
    expect(weeks.every((w) => w.length === 7)).toBe(true)
    const first = weeks[0].findIndex((d) => d !== null)
    // 1 Azar 1405 (2026-11-22) is a Sunday → second column after Saturday.
    expect(weekdayOf('2026-11-22')).toBe(0)
    expect(first).toBe(1)
    expect(weeks.flat().filter(Boolean)).toHaveLength(30)
  })

  it('labels months and weekdays in Persian', () => {
    expect(monthLabel('2026-12-11', 'fa')).toContain('آذر')
    expect(weekdayNames('fa', 6)[0]).toBe('شنبه')
  })
})

describe('Gregorian months', () => {
  it('keeps plain Gregorian months', () => {
    expect(monthStart('2026-12-11', 'gregory')).toBe('2026-12-01')
    expect(daysOfMonth('2028-02-10', 'gregory')).toHaveLength(29)
    expect(shiftMonth('2026-12-11', 'gregory', 1)).toBe('2027-01-01')
    expect(shiftMonth('2026-03-31', 'gregory', -1)).toBe('2026-02-01')
    expect(monthLabel('2026-12-11', 'en')).toBe('December 2026')
  })

  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('week start', () => {
  it('starts the week on Saturday for fa', () => {
    expect(weekStartOf('fa')).toBe(6)
  })
})
