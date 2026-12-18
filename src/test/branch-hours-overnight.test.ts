import { describe, expect, it } from 'vitest'
import { hoursNote, wrongDays } from '@/lib/branch-hours-form'
import type { BranchBusinessHours } from '@/types/branch'

const day = (open: string, close: string, isClosed = false): BranchBusinessHours => ({ day: 'Monday', open, close, isClosed })

describe('branch hours: closing after midnight is allowed', () => {
  it('only a missing time is wrong', () => {
    expect(wrongDays([day('18:00', '02:00')])).toEqual([])
    expect(wrongDays([day('09:00', '00:00')])).toEqual([])
    expect(wrongDays([day('09:00', '09:00')])).toEqual([])
    expect(wrongDays([day('09:00', '')])).toEqual(['Monday'])
    expect(wrongDays([day('', '', true)])).toEqual([])
  })

  it('tells the owner how the times read', () => {
    expect(hoursNote(day('18:00', '02:00'))).toBe('nextDay')
    expect(hoursNote(day('09:00', '00:00'))).toBe('nextDay')
    expect(hoursNote(day('10:00', '10:00'))).toBe('allDay')
    expect(hoursNote(day('09:00', '12:00'))).toBe('noon')
    expect(hoursNote(day('09:00', '22:00'))).toBeNull()
    expect(hoursNote(day('09:00', '12:00', true))).toBeNull()
  })
})
