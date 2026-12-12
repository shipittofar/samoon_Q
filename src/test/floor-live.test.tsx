/**
 * Phase 5: the staff's live floor. Each table's state, the table panel's
 * actions and walk-in guests, and the mock that mirrors the server.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import type { PlanFloor, PlanTable } from '@/types/floor-plan'
import type { LiveFloor, LiveReservation, LiveTable } from '@/services/floor-live.service'

const h = vi.hoisted(() => ({
  get: vi.fn(), post: vi.fn(), seat: vi.fn(), canManage: true,
}))
vi.mock('@/services/axios.instance', () => ({ default: { get: h.get, post: h.post, patch: vi.fn(), put: vi.fn() } }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/hooks', () => ({
  usePermission: () => h.canManage,
  useUpdateReservationStatus: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('@/hooks/floor-live', () => ({ useSeatWalkIn: () => ({ mutate: h.seat, isPending: false }) }))
vi.mock('@/hooks/reservation-tables', () => ({
  useReservationTableOptions: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useSetReservationTables: () => ({ mutate: vi.fn(), isPending: false }),
}))

const withIntl = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
)

const table = (code: string, over: Partial<PlanTable> = {}): PlanTable => ({
  id: `id-${code}`, area_id: null, kind: 'table', shape: 'square', code, name: '', seats: 4, min_party: 1,
  max_party: 4, bookable: true, tags: [], x: 100, y: 100, width: 80, height: 80, rotation: 0, ...over,
})

const NOW = '2026-12-12T16:00:00.000Z'
const at = (minutes: number) => new Date(Date.parse(NOW) + minutes * 60_000).toISOString()
const res = (over: Partial<LiveReservation> = {}): LiveReservation => ({
  id: 'r1', guest_name: 'Sara', guest_phone: '0912', party_size: 3, status: 'confirmed', source: 'online', notes: '',
  date: '2026-12-12', time: '19:30', ends: '21:30', starts_at: at(0), ends_at: at(120), late: false,
  table_ids: ['id-T1'], table_codes: ['T1'], ...over,
})
const row = (id: string, over: Partial<LiveTable> = {}): LiveTable => ({
  id, state: 'free', reservation: null, next: null, orders: { open: 0, ready: 0 }, ...over,
})
const floorNow = (tables: LiveTable[]): LiveFloor => ({ now: NOW, time: '19:30', tables, unplaced: [] })

describe('live floor API', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    h.get.mockReset()
    h.post.mockReset()
  })

  it('reads the live state and seats walk-ins', async () => {
    const { floorLiveService } = await import('@/services/floor-live.service')
    h.get.mockResolvedValue({ data: floorNow([]) })
    await floorLiveService.live('t1', 'b1')
    expect(h.get).toHaveBeenCalledWith('/floor-plans/console/tenants/t1/branches/b1/live/')
    h.post.mockResolvedValue({
      data: {
        id: 'w1', branch_id: 'b1', guest_name: '', guest_phone: '', party_size: 3, reserved_at: NOW,
        local_date: '2026-12-12', local_time: '19:30', status: 'seated', source: 'walk_in', created_at: NOW,
      },
    })
    const seated = await floorLiveService.walkIn('t1', 'b1', { tableIds: ['a'], guests: 3, name: 'Reza' })
    expect(h.post).toHaveBeenCalledWith('/reservations/console-reservations/tenants/t1/branches/b1/walk-ins/', {
      table_ids: ['a'], party_size: 3, guest_name: 'Reza', guest_phone: '', notes: '',
    })
    expect([seated.status, seated.source, seated.guests]).toEqual(['seated', 'walk_in', 3])
  })

  it('knows when walk-ins fit before the next booking', async () => {
    const { walkInRoom, minutesUntil, asReservation } = await import('@/services/floor-live.service')
    const live = floorNow([])
    expect(minutesUntil(live, { starts_at: at(45) })).toBe(45)
    expect(walkInRoom(live, row('a'))).toBe('ok')
    expect(walkInRoom(live, row('a', { state: 'seated' }))).toBe('busy')
    expect(walkInRoom(live, row('a', { state: 'due', reservation: res() }))).toBe('busy')
    expect(walkInRoom(live, row('a', { state: 'reserved', reservation: res({ starts_at: at(20) }) }))).toBe('too_soon')
    expect(walkInRoom(live, row('a', { state: 'reserved', reservation: res({ starts_at: at(40) }) }))).toBe('ok')
    expect(walkInRoom(live, row('a', { next: res({ starts_at: at(10) }) }))).toBe('too_soon')
    const r = asReservation(res({ table_ids: ['x', 'y'], table_codes: ['A', 'B'] }), 'b1')
    expect([r.guests, r.name, r.tables?.map((t) => t.code), r.branch_id]).toEqual([3, 'Sara', ['A', 'B'], 'b1'])
  })
})

describe('the live plan', () => {
  it('colours each table by its state and says who is there', async () => {
    const { LiveFloorCanvas, captionFor, toneFor } = await import('@/components/floor-plan/LiveFloorCanvas')
    const t1 = table('T1'), t2 = table('T2', { x: 300 }), t3 = table('T3', { x: 500 })
    const live = new Map([
      ['id-T1', row('id-T1', { state: 'seated', reservation: res(), orders: { open: 2, ready: 1 } })],
      ['id-T2', row('id-T2', { state: 'due', reservation: res({ id: 'r2', late: true, time: '19:10' }) })],
    ])
    expect(captionFor(t1, live.get('id-T1'))).toBe('3/4')
    expect(captionFor(t2, live.get('id-T2'))).toBe('19:10')
    expect(captionFor(t3, undefined)).toBe('4')
    expect(toneFor(live.get('id-T2'))?.stroke).toBe('var(--danger)')

    const floor: PlanFloor = {
      id: 'f', name: 'Ground', level: 0, width_cm: 800, height_cm: 400, areas: [], fixtures: [], tables: [t1, t2, t3],
    }
    const onSelect = vi.fn()
    render(withIntl(
      <LiveFloorCanvas floor={floor} live={live} selectedId={null} onSelect={onSelect}
        fixtureLabel={(f) => f.kind} tableLabel={(tb, s) => `${tb.code} ${s?.state ?? 'free'}`} />,
    ))
    const cell = screen.getByTestId('live-table-T1')
    expect(cell).toHaveAttribute('data-state', 'seated')
    expect(cell).toHaveAccessibleName('T1 seated')
    expect(within(cell).getByText('2')).toBeInTheDocument()
    expect(screen.getByTestId('live-table-T3')).toHaveAttribute('data-state', 'free')
    await userEvent.click(screen.getByTestId('live-table-T2'))
    fireEvent.keyDown(screen.getByTestId('live-table-T3'), { key: 'Enter' })
    expect(onSelect.mock.calls).toEqual([['id-T2'], ['id-T3']])
  })
})

describe('fitting the plan', () => {
  it('shows the part of the floor with something on it', async () => {
    const { contentBox } = await import('@/components/floor-plan/LiveFloorCanvas')
    const floor: PlanFloor = {
      id: 'f', name: 'G', level: 0, width_cm: 3000, height_cm: 2000, areas: [], fixtures: [],
      tables: [table('A', { x: 1000, y: 500 }), table('B', { x: 1400, y: 900, rotation: 45 })],
    }
    const turned = Math.hypot(80, 80) / 2
    expect(contentBox(floor)).toEqual({ x: 880, y: 380, width: 1400 + turned + 80 - 880, height: 900 + turned + 80 - 380 })
    // Kept inside the floor; an empty floor shows whole.
    expect(contentBox({ ...floor, tables: [table('C', { x: 20, y: 20 })] })).toMatchObject({ x: 0, y: 0 })
    expect(contentBox({ ...floor, tables: [] })).toEqual({ x: 0, y: 0, width: 3000, height: 2000 })
  })
})

describe('the table panel', () => {
  // The panel pulls in the reservation screens' modules: load them once.
  beforeAll(async () => {
    await import('@/components/floor-plan/LiveTablePanel')
  }, 120_000)

  beforeEach(() => {
    h.seat.mockReset()
    h.canManage = true
  })

  it('seats walk-in guests at a free table', async () => {
    const { LiveTablePanel } = await import('@/components/floor-plan/LiveTablePanel')
    const t2 = table('T2', { seats: 2, max_party: 3 })
    const live = row('id-T2', { next: res({ time: '22:00', guest_name: '', source: 'walk_in', party_size: 2, starts_at: at(150) }) })
    render(withIntl(<LiveTablePanel table={t2} live={live} floor={floorNow([live])} branchId="b1" areaName="Terrace" />))
    expect(screen.getByTestId('live-table-state')).toHaveTextContent('Free')
    expect(screen.getByText('2 seats · Terrace')).toBeInTheDocument()
    expect(screen.getByTestId('live-table-next')).toHaveTextContent('Next: 22:00 · Walk-in · 2 guests')
    await userEvent.click(screen.getByRole('button', { name: 'More guests' }))
    expect(screen.getByRole('status')).toHaveTextContent('More guests than its 2 seats')
    await userEvent.type(screen.getByLabelText('Name (optional)'), ' Reza ')
    await userEvent.click(screen.getByRole('button', { name: 'Seat now' }))
    expect(h.seat).toHaveBeenCalledWith({ tableIds: ['id-T2'], guests: 3, name: 'Reza' }, expect.anything())
  })

  it('shows late guests with their actions, and no walk-ins at a taken table', async () => {
    const { LiveTablePanel } = await import('@/components/floor-plan/LiveTablePanel')
    const live = row('id-T1', { state: 'due', reservation: res({ late: true, notes: 'Birthday' }), orders: { open: 1, ready: 0 } })
    render(withIntl(<LiveTablePanel table={table('T1')} live={live} floor={floorNow([live])} branchId="b1" areaName="" />))
    expect(screen.getByTestId('live-table-state')).toHaveTextContent('Late')
    const card = screen.getByTestId('live-reservation')
    expect(within(card).getByText('Sara')).toBeInTheDocument()
    expect(within(card).getByText('3 guests')).toBeInTheDocument()
    expect(within(card).getByText('Birthday')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Move' })).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: /Open/ })).toHaveAttribute('href', '/console/reservations/r1')
    expect(screen.getByTestId('live-table-orders')).toHaveTextContent('1 open order')
    expect(screen.queryByTestId('walk-in-form')).toBeNull()
  })

  it('a booking too soon keeps walk-ins away, and staff who only look see no form', async () => {
    const { LiveTablePanel } = await import('@/components/floor-plan/LiveTablePanel')
    const live = row('id-T1', { state: 'reserved', reservation: res({ time: '19:50', starts_at: at(20) }) })
    const { unmount } = render(withIntl(
      <LiveTablePanel table={table('T1')} live={live} floor={floorNow([live])} branchId="b1" areaName="" />,
    ))
    expect(screen.getByTestId('walk-in-too-soon')).toHaveTextContent('Booked at 19:50')
    unmount()
    h.canManage = false
    render(withIntl(<LiveTablePanel table={table('T1')} live={row('id-T1')} floor={floorNow([])} branchId="b1" areaName="" />))
    expect(screen.queryByTestId('walk-in-form')).toBeNull()
  })
})

describe('mock live floor', () => {
  beforeEach(async () => {
    const { mockFloorLive } = await import('@/lib/mock-floor-live')
    mockFloorLive.reset()
  })

  it('works out states like the server and follows staff actions', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { mockFloorLive } = await import('@/lib/mock-floor-live')
    const tables = [table('A'), table('B'), table('C'), table('D'), table('E')]
    let live = await mockFloorLive.live('b1', tables)
    const state = (code: string) => live.tables.find((t) => t.id === `id-${code}`)!
    expect(['A', 'B', 'C', 'D', 'E'].map((c) => state(c).state)).toEqual(['seated', 'due', 'reserved', 'free', 'free'])
    expect(state('B').reservation?.late).toBe(true)
    expect(state('D').next?.guest_name).toBe('Ali Navabi')
    expect(live.unplaced.map((r) => r.guest_name)).toEqual(['Neda Sohrabi'])

    // A no-show frees B; a walk-in takes E; a taken table refuses one.
    mockFloorLive.setStatus(state('B').reservation!.id, 'no_show')
    const walkIn = await mockFloorLive.walkIn('b1', { tableIds: ['id-E'], guests: 2 })
    expect([walkIn.status, walkIn.source, walkIn.tables?.[0].code]).toEqual(['seated', 'walk_in', 'E'])
    await expect(mockFloorLive.walkIn('b1', { tableIds: ['id-A'], guests: 2 })).rejects.toMatchObject({
      response: { data: { error: { code: 'reservation_table_unavailable' } } },
    })
    live = await mockFloorLive.live('b1', tables)
    expect([state('B').state, state('E').state]).toEqual(['free', 'seated'])
    // Waiting guests get a table.
    const options = mockFloorLive.tableOptions(live.unplaced[0].id)!
    expect(options.find((o) => o.code === 'A')?.free).toBe(false)
    mockFloorLive.setTables(live.unplaced[0].id, ['id-D'])
    live = await mockFloorLive.live('b1', tables)
    expect(live.unplaced).toEqual([])
    expect(state('D').state).toBe('reserved')
    vi.useRealTimers()
  })
})
