/**
 * Phase 7: the staff's timeline, a day of reservations table by table, and
 * the mock that lays it out like the server.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import type { PlanFloor, PlanTable } from '@/types/floor-plan'
import type { FloorTimeline, LiveReservation } from '@/services/floor-live.service'

const h = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/services/axios.instance', () => ({ default: { get: h.get, post: vi.fn(), patch: vi.fn(), put: vi.fn() } }))

const withIntl = (ui: React.ReactNode, locale: 'en' | 'fa' = 'en') => (
  <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : fa} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
)

const table = (code: string, over: Partial<PlanTable> = {}): PlanTable => ({
  id: `id-${code}`, area_id: null, kind: 'table', shape: 'square', code, name: '', seats: 4, min_party: 1,
  max_party: 4, bookable: true, tags: [], x: 100, y: 100, width: 80, height: 80, rotation: 0, ...over,
})
const floor = (id: string, name: string, tables: PlanTable[]): PlanFloor => ({
  id, name, level: 0, width_cm: 1000, height_cm: 800, areas: [], tables, fixtures: [],
})

// 12:00 in Tehran (UTC+3:30).
const START = '2026-12-12T08:30:00.000Z'
const at = (minutes: number) => new Date(Date.parse(START) + minutes * 60_000).toISOString()
const booking = (id: string, from: number, over: Partial<LiveReservation> = {}): LiveReservation => ({
  id, guest_name: 'Sara', guest_phone: '0912', party_size: 2, status: 'confirmed', source: 'online', notes: '',
  date: '2026-12-12', time: '', ends: '', starts_at: at(from), ends_at: at(from + 120), late: false,
  table_ids: ['id-T1'], table_codes: ['T1'], ...over,
})
const day = (over: Partial<FloorTimeline> = {}): FloorTimeline => ({
  date: '2026-12-12', closed: false, zone: 'Asia/Tehran', start: START, end: at(600), now: at(240),
  tables: [], unplaced: [], ...over,
})

describe('timeline API', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    h.get.mockReset()
  })

  it('reads a day, today when none is given', async () => {
    const { floorLiveService } = await import('@/services/floor-live.service')
    h.get.mockResolvedValue({ data: day() })
    await floorLiveService.timeline('t1', 'b1', '2026-12-14')
    expect(h.get).toHaveBeenCalledWith('/floor-plans/console/tenants/t1/branches/b1/timeline/', { params: { date: '2026-12-14' } })
    await floorLiveService.timeline('t1', 'b1')
    expect(h.get).toHaveBeenLastCalledWith('/floor-plans/console/tenants/t1/branches/b1/timeline/', { params: undefined })
  })
})

describe('timeline helpers', () => {
  it('names what each booking is doing', async () => {
    const { bookingKind } = await import('@/components/floor-plan/TableTimeline')
    const now = Date.parse(at(240))
    expect(bookingKind(booking('a', 300), now)).toBe('upcoming')
    expect(bookingKind(booking('a', 230), now)).toBe('due')
    expect(bookingKind(booking('a', 200, { late: true }), now)).toBe('late')
    expect(bookingKind(booking('a', 200, { status: 'seated' }), now)).toBe('seated')
    expect(bookingKind(booking('a', 0, { status: 'completed' }), now)).toBe('done')
    expect(bookingKind(booking('a', 0, { status: 'no_show' }), now)).toBe('noShow')
  })

  it('puts overlapping bookings in their own lanes and shifts days', async () => {
    const { lanesOf, shiftDay } = await import('@/components/floor-plan/TableTimeline')
    const lanes = lanesOf([booking('c', 240), booking('a', 0), booking('b', 90)])
    expect(lanes.map((l) => [l.booking.id, l.lane])).toEqual([['a', 0], ['b', 1], ['c', 0]])
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28')
  })
})

describe('the timeline', () => {
  it('draws a row per table with its bookings, the hours and now', async () => {
    const { TableTimeline } = await import('@/components/floor-plan/TableTimeline')
    const onSelect = vi.fn()
    const first = booking('r1', 60, { time: '13:00', ends: '15:00', guest_name: 'Sara', party_size: 3 })
    const big = booking('r2', 300, {
      time: '17:00', ends: '19:00', guest_name: '', source: 'walk_in', status: 'seated',
      table_ids: ['id-T1', 'id-T2'], table_codes: ['T1', 'T2'],
    })
    render(withIntl(
      <TableTimeline
        timeline={day({ now: at(30), tables: [{ id: 'id-T1', bookings: [first, big] }, { id: 'id-T2', bookings: [big] }, { id: 'id-T3', bookings: [] }] })}
        floors={[floor('f1', 'Ground', [table('T1'), table('T2')]), floor('f2', 'Roof', [table('T3', { seats: 6 })])]}
        selectedId="r2" onSelect={onSelect}
      />,
    ))
    expect(screen.getByRole('region', { name: /Reservations on .* by table/ })).toBeInTheDocument()
    const t1 = screen.getByRole('group', { name: 'Table T1, 4 seats' })
    expect(within(t1).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Sara, 13:00–15:00, 3 guests, Booked',
      'Walk-in, 17:00–19:00, 2 guests, Seated, T1 + T2',
    ])
    expect(within(screen.getByRole('group', { name: 'Table T2, 4 seats' })).getByRole('button', { pressed: true })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Table T3, 6 seats' })).queryAllByRole('button')).toHaveLength(0)
    // Floors label their tables when there are several.
    expect(screen.getByRole('group', { name: 'Roof' })).toBeInTheDocument()
    // 12:00..22:00 in the branch's zone, now at 12:30.
    expect(screen.getByText('12:00')).toBeInTheDocument()
    expect(screen.getByText('21:00')).toBeInTheDocument()
    const bar = screen.getByTestId('timeline-booking-r1')
    expect(bar.style.insetInlineStart).toBe('89px')
    expect(screen.getByTestId('timeline-now').style.insetInlineStart).toBe(`${120 + 44}px`)
    fireEvent.click(bar)
    expect(onSelect).toHaveBeenCalledWith(first)
    expect(screen.queryByTestId('timeline-note')).toBeNull()
  })

  it('says when the day is closed or empty, and has no now line on another day', async () => {
    const { TableTimeline } = await import('@/components/floor-plan/TableTimeline')
    const { rerender } = render(withIntl(
      <TableTimeline timeline={day({ closed: true, now: at(-2000) })} floors={[floor('f1', 'G', [table('T1')])]} selectedId={null} onSelect={vi.fn()} />,
    ))
    expect(screen.getByTestId('timeline-note')).toHaveTextContent('Closed on this day')
    expect(screen.queryByTestId('timeline-now')).toBeNull()
    rerender(withIntl(
      <TableTimeline timeline={day()} floors={[floor('f1', 'G', [table('T1')])]} selectedId={null} onSelect={vi.fn()} />,
    ))
    expect(screen.getByTestId('timeline-note')).toHaveTextContent('No reservations on this day.')
  })

  it('shows Persian digits and hours in Persian', async () => {
    const { TableTimeline } = await import('@/components/floor-plan/TableTimeline')
    render(withIntl(
      <TableTimeline timeline={day()} floors={[floor('f1', 'G', [table('T1')])]} selectedId={null} onSelect={vi.fn()} />, 'fa',
    ))
    expect(screen.getByText('۱۲:۰۰')).toBeInTheDocument()
    expect(screen.getByText('این روز رزروی ندارد.')).toBeInTheDocument()
  })
})

describe('mock timeline', () => {
  it('lays out the seeded reservations of today by table', async () => {
    // The seed sits around "now" (40 min ago … 2½ h ahead): pin the clock to
    // mid-afternoon so none of it spills into yesterday or tomorrow.
    vi.useFakeTimers({ toFake: ['Date'] })
    const noon = new Date(); noon.setHours(14, 0, 0, 0)
    vi.setSystemTime(noon)
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'true')
    const { mockFloorLive } = await import('@/lib/mock-floor-live')
    mockFloorLive.reset()
    const tables = [table('A'), table('B'), table('C'), table('D')]
    const data = await mockFloorLive.timeline('b-mock', tables)
    expect(data.tables.map((r) => r.bookings.length)).toEqual([1, 1, 1, 1])
    expect(data.unplaced).toHaveLength(1)
    // Whole hours on the clock of the zone it reports.
    for (const edge of [data.start, data.end]) expect(new Date(edge).getMinutes()).toBe(0)
    expect(Date.parse(data.start)).toBeLessThanOrEqual(Date.parse(data.tables[0].bookings[0].starts_at))
    const tomorrow = await mockFloorLive.timeline('b-mock', tables, '2099-01-01')
    expect(tomorrow.tables.every((r) => !r.bookings.length)).toBe(true)
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    vi.useRealTimers()
  }, 60_000)
})
