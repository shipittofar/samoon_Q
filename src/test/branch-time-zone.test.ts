import { describe, expect, it } from 'vitest'
import { branchTimeZone, PLATFORM_TIME_ZONE, wallClockIn } from '@/lib/datetime'
import { resolveBranchHoursStatus, resolveLocationHoursStatus } from '@/lib/branch-hours'
import type { BranchBusinessHours } from '@/types/branch'

describe('branchTimeZone', () => {
  it('uses the branch zone when it names a place', () => {
    expect(branchTimeZone('Europe/London')).toBe('Europe/London')
  })

  it('reads a missing, "UTC" or unknown zone as the platform zone, like the backend', () => {
    expect(PLATFORM_TIME_ZONE).toBe('Asia/Tehran')
    expect(branchTimeZone(undefined)).toBe('Asia/Tehran')
    expect(branchTimeZone('')).toBe('Asia/Tehran')
    expect(branchTimeZone('UTC')).toBe('Asia/Tehran')
    expect(branchTimeZone('Mars/Base')).toBe('Asia/Tehran')
  })
})

describe('wallClockIn', () => {
  it('gives the day, weekday and minutes on the wall there', () => {
    // 2026-12-11 21:00 UTC: still Friday 21:00 in London, already Saturday 00:30 in Tehran.
    const now = new Date('2026-12-11T21:00:00Z')
    expect(wallClockIn('Europe/London', now)).toEqual({ date: '2026-12-11', weekday: 5, minutes: 21 * 60 })
    expect(wallClockIn('Asia/Tehran', now)).toEqual({ date: '2026-12-12', weekday: 6, minutes: 30 })
  })
})

describe('open now follows the branch clock, not the device', () => {
  const hours: BranchBusinessHours[] = [
    { day: 'Friday', open: '09:00', close: '22:00', isClosed: false },
    { day: 'Saturday', open: '12:00', close: '23:00', isClosed: false },
  ] as BranchBusinessHours[]
  // 2026-12-11 19:00 UTC = Friday 22:30 in Tehran (closed), Friday 19:00 in London (open).
  const now = new Date('2026-12-11T19:00:00Z')

  it('is closed in Tehran after closing time', () => {
    expect(resolveBranchHoursStatus(hours, now, 'Asia/Tehran')).toEqual({ openNow: false, todayHours: '09:00–22:00' })
    // No zone means the platform zone.
    expect(resolveBranchHoursStatus(hours, now).openNow).toBe(false)
  })

  it('is open in London at the same moment', () => {
    expect(resolveBranchHoursStatus(hours, now, 'Europe/London').openNow).toBe(true)
  })

  it('uses the branch weekday across midnight', () => {
    // 21:00 UTC Friday = 00:30 Saturday in Tehran → Saturday hours, not yet open.
    expect(resolveBranchHoursStatus(hours, new Date('2026-12-11T21:00:00Z'), 'Asia/Tehran')).toEqual({ openNow: false, todayHours: '12:00–23:00' })
  })

  it('applies to storefront working hours too', () => {
    const working = [{ day: 'Friday', open: '09:00', close: '22:00', is_closed: false }]
    expect(resolveLocationHoursStatus(working as never, now, 'Europe/London').openNow).toBe(true)
    expect(resolveLocationHoursStatus(working as never, now).openNow).toBe(false)
  })
})
