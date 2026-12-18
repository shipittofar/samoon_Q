import { describe, expect, it } from 'vitest'
import { slotsFromHours } from '@/lib/reservation-slots'

const week = (open: string, close: string, closed: string[] = []) =>
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    .map((day) => ({ day, open, close, isClosed: closed.includes(day) }))

// 2026-12-25 is a Friday.
const FRIDAY = '2026-12-25'
const EARLIER = { date: '2026-12-01', minutes: 0 }

describe('slotsFromHours (mirrors the server day_slots)', () => {
  it('offers every half hour from opening to an hour before closing', () => {
    const slots = slotsFromHours(week('10:00', '23:00'), FRIDAY, EARLIER)
    expect(slots[0].time).toBe('10:00')
    expect(slots.at(-1)?.time).toBe('22:00')
    expect(slots).toHaveLength(25)
    expect(slots.every((s) => s.status === 'available')).toBe(true)
  })

  it('carries hours past midnight into the next day', () => {
    const times = slotsFromHours(week('16:00', '02:00'), FRIDAY, EARLIER).map((s) => s.time)
    expect(times.slice(0, 3)).toEqual(['00:00', '00:30', '01:00'])
    expect(times).toContain('16:00')
    expect(times.at(-1)).toBe('23:30')
  })

  it('a closed day keeps only the night before', () => {
    const times = slotsFromHours(week('16:00', '02:00', ['Friday']), FRIDAY, EARLIER).map((s) => s.time)
    expect(times).toEqual(['00:00', '00:30', '01:00'])
  })

  it('times before now plus the lead time are past', () => {
    const slots = slotsFromHours(week('10:00', '23:00'), FRIDAY, { date: FRIDAY, minutes: 12 * 60 })
    expect(slots.find((s) => s.time === '12:30')?.status).toBe('past')
    expect(slots.find((s) => s.time === '13:00')?.status).toBe('available')
  })
})
