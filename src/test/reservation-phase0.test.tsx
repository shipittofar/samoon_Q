/**
 * Reservations phase 0: booked times show as taken on the booking page, and
 * the console list starts with every upcoming reservation instead of today only.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { freeSlotTimes, normalizeDaySlots, type DaySlot } from '@/lib/reservation-slots'
import { localDay, reservationListDates } from '@/lib/reservation-list'
import { ReservationSlotPicker } from '@/components/reservation/ReservationSlotPicker'

const MESSAGES = { en, fa, ar }
const wrap = (ui: React.ReactNode, locale: 'en' | 'fa' | 'ar' = 'en') =>
  render(<NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>)

describe('day slots from the server', () => {
  it('reads the detailed answer', () => {
    expect(normalizeDaySlots([{ time: '19:00', status: 'full' }, { time: '19:30', status: 'available' }])).toEqual([
      { time: '19:00', status: 'full' },
      { time: '19:30', status: 'available' },
    ])
  })

  it('still reads the older list of free times', () => {
    expect(normalizeDaySlots(['12:00', '12:30'])).toEqual([
      { time: '12:00', status: 'available' },
      { time: '12:30', status: 'available' },
    ])
  })

  it('treats an unknown status as not bookable and drops junk', () => {
    expect(normalizeDaySlots([{ time: '13:00', status: 'weird' }, 5, null, { status: 'full' }])).toEqual([
      { time: '13:00', status: 'full' },
    ])
    expect(normalizeDaySlots({ detail: 'x' })).toEqual([])
  })

  it('only free times can be picked', () => {
    const slots: DaySlot[] = [
      { time: '12:00', status: 'past' },
      { time: '13:00', status: 'full' },
      { time: '14:00', status: 'available' },
    ]
    expect(freeSlotTimes(slots)).toEqual(['14:00'])
  })
})

describe('ReservationSlotPicker', () => {
  const slots: DaySlot[] = [
    { time: '18:00', status: 'past' },
    { time: '19:00', status: 'full' },
    { time: '20:00', status: 'available' },
  ]

  it('shows booked and passed times disabled, the rest pickable', async () => {
    const onSelect = vi.fn()
    wrap(<ReservationSlotPicker slots={slots} selected="" onSelect={onSelect} />)
    const booked = screen.getByRole('button', { name: '19:00, booked' })
    const passed = screen.getByRole('button', { name: '18:00, too late to book' })
    expect(booked).toBeDisabled()
    expect(passed).toBeDisabled()
    await userEvent.click(booked)
    expect(onSelect).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: '20:00' }))
    expect(onSelect).toHaveBeenCalledWith('20:00')
    expect(screen.getByText(en.reservation.slotTakenLegend)).toBeInTheDocument()
  })

  it('marks the chosen time', () => {
    wrap(<ReservationSlotPicker slots={slots} selected="20:00" onSelect={vi.fn()} />)
    expect(screen.getByRole('button', { name: '20:00' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('has its words in Persian and Arabic', () => {
    wrap(<ReservationSlotPicker slots={slots} selected="" onSelect={vi.fn()} />, 'fa')
    expect(screen.getByTitle(fa.reservation.slotTaken)).toBeDisabled()
    expect(ar.reservation.slotTakenAria).toContain('{time}')
  })
})

describe('console reservation list dates', () => {
  it('upcoming asks for today onwards, day asks for one day', () => {
    expect(reservationListDates('upcoming', '2026-12-20', '2026-12-11')).toEqual({ date_from: '2026-12-11' })
    expect(reservationListDates('day', '2026-12-20', '2026-12-11')).toEqual({ date: '2026-12-20' })
  })

  it('uses the local calendar day', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})
