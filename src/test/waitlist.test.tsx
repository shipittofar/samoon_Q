/**
 * Phase 7: the waitlist. The API, the staff's panel beside the live floor,
 * the guest's offer on full times and their own list, and the mock.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import type { BranchWaitlist, ConsoleWaitlistEntry, MyWaitlistEntry } from '@/services/waitlist.service'

const h = vi.hoisted(() => ({
  get: vi.fn(), post: vi.fn(), canManage: true,
  list: { data: undefined as unknown, isError: false, refetch: vi.fn() },
  act: vi.fn(), add: vi.fn(), join: vi.fn(), leave: vi.fn(), mine: [] as unknown[],
  toastError: vi.fn(),
}))
vi.mock('@/services/axios.instance', () => ({ default: { get: h.get, post: h.post, patch: vi.fn(), put: vi.fn() } }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: h.toastError } }))
vi.mock('@/hooks', () => ({ usePermission: () => h.canManage }))
vi.mock('@/hooks/waitlist', () => ({
  useBranchWaitlist: () => h.list,
  useWaitlistActions: () => ({ act: { mutate: h.act, isPending: false }, add: { mutate: h.add, isPending: false } }),
  useJoinWaitlist: () => ({ mutate: h.join, isPending: false }),
  useMyWaitlist: () => ({ data: h.mine }),
  useLeaveWaitlist: () => ({ mutate: h.leave, isPending: false }),
}))

const withIntl = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
)

const NOW = '2026-12-12T16:00:00.000Z'
const at = (minutes: number) => new Date(Date.parse(NOW) + minutes * 60_000).toISOString()
const entry = (over: Partial<ConsoleWaitlistEntry> = {}): ConsoleWaitlistEntry => ({
  id: 'w1', branch_id: 'b1', source: 'walk_in', status: 'waiting', date: '2026-12-12', wanted_at: null,
  wanted_time: null, party_size: 2, guest_name: 'Reza', guest_phone: '0935', notes: '', created_at: at(-12),
  called_at: null, called_table_code: '', reservation_id: null, fits: [], ...over,
})
const table = (code: string, seats = 4) => ({ id: `id-${code}`, code, seats, bookable: true })
const list = (entries: ConsoleWaitlistEntry[], done: BranchWaitlist['done'] = {}): BranchWaitlist => ({
  date: '2026-12-12', now: NOW, entries, done,
})

beforeEach(() => {
  h.get.mockReset()
  h.post.mockReset()
  h.act.mockReset()
  h.add.mockReset()
  h.join.mockReset()
  h.leave.mockReset()
  h.toastError.mockReset()
  h.canManage = true
  h.list = { data: undefined, isError: false, refetch: vi.fn() }
  h.mine = []
})

describe('waitlist API', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
  })

  it('sends what the server takes', async () => {
    const { waitlistService } = await import('@/services/waitlist.service')
    h.get.mockResolvedValue({ data: [] })
    h.post.mockResolvedValue({ data: {} })
    await waitlistService.join({ branchId: 'b1', date: '2026-12-14', time: '19:00', guests: 3, name: 'Sara', phone: '0912' })
    expect(h.post).toHaveBeenLastCalledWith('/reservations/waitlist/', {
      branch_id: 'b1', date: '2026-12-14', time: '19:00', party_size: 3, guest_name: 'Sara', guest_phone: '0912', notes: '',
    })
    await waitlistService.mine()
    expect(h.get).toHaveBeenLastCalledWith('/reservations/waitlist/')
    await waitlistService.leave('w1')
    expect(h.post).toHaveBeenLastCalledWith('/reservations/waitlist/w1/leave/')

    const base = '/reservations/console-reservations/tenants/t1/'
    await waitlistService.branch('t1', 'b1')
    expect(h.get).toHaveBeenLastCalledWith(`${base}branches/b1/waitlist/`, { params: undefined })
    await waitlistService.addWalkIn('t1', 'b1', { guests: 4, name: 'Reza' })
    expect(h.post).toHaveBeenLastCalledWith(`${base}branches/b1/waitlist/`, {
      party_size: 4, guest_name: 'Reza', guest_phone: '', notes: '',
    })
    await waitlistService.call('t1', 'w1', 'tb')
    expect(h.post).toHaveBeenLastCalledWith(`${base}waitlist/w1/call/`, { table_id: 'tb' })
    await waitlistService.seat('t1', 'w1', ['tb'])
    expect(h.post).toHaveBeenLastCalledWith(`${base}waitlist/w1/seat/`, { table_ids: ['tb'] })
    await waitlistService.book('t1', 'w1', 'tb')
    expect(h.post).toHaveBeenLastCalledWith(`${base}waitlist/w1/book/`, { table_id: 'tb' })
    await waitlistService.remove('t1', 'w1')
    expect(h.post).toHaveBeenLastCalledWith(`${base}waitlist/w1/remove/`)
  })

  it('knows when guests can sit now and when to book ahead', async () => {
    const { seatableNow, bookableAhead } = await import('@/services/waitlist.service')
    expect(seatableNow({ wanted_at: null }, NOW)).toBe(true)
    expect(seatableNow({ wanted_at: at(60) }, NOW)).toBe(true)
    expect(seatableNow({ wanted_at: at(61) }, NOW)).toBe(false)
    expect(bookableAhead({ wanted_at: at(1) }, NOW)).toBe(true)
    expect(bookableAhead({ wanted_at: at(0) }, NOW)).toBe(false)
    expect(bookableAhead({ wanted_at: null }, NOW)).toBe(false)
  })
})

describe('the staff panel', () => {
  it('lists who waits, with the tables that fit, and seats or calls them', async () => {
    const { WaitlistPanel } = await import('@/components/floor-plan/WaitlistPanel')
    h.list.data = list([
      entry({ fits: [table('T4'), table('VIP', 8)] }),
      entry({
        id: 'w2', source: 'online', guest_name: 'Kian', party_size: 4, wanted_at: at(180), wanted_time: '22:30',
        fits: [table('B1')], created_at: at(-40),
      }),
      entry({ id: 'w3', guest_name: '', status: 'called', called_at: at(-3), called_table_code: 'T2', fits: [] }),
    ], { seated: 2, left: 1 })
    render(withIntl(<WaitlistPanel branchId="b1" />))
    expect(screen.getByTestId('waitlist-count')).toHaveTextContent('3')
    expect(screen.getByTestId('waitlist-ready')).toHaveTextContent('A table is free for Reza: T4.')
    expect(screen.getByText('2 seated · 1 left')).toBeInTheDocument()

    const first = within(screen.getByTestId('waitlist-entry-w1'))
    expect(first.getByText(/Waiting 12 min/)).toBeInTheDocument()
    fireEvent.click(first.getByRole('radio', { name: 'VIP · 8' }))
    fireEvent.click(first.getByRole('button', { name: 'Seat at VIP' }))
    expect(h.act).toHaveBeenLastCalledWith({ kind: 'seat', id: 'w1', tableIds: ['id-VIP'] }, expect.anything())
    fireEvent.click(first.getByRole('button', { name: 'Call' }))
    expect(h.act).toHaveBeenLastCalledWith({ kind: 'call', id: 'w1', tableId: 'id-VIP' }, expect.anything())

    // Online guests for later: booked ahead, not seated.
    const later = within(screen.getByTestId('waitlist-entry-w2'))
    expect(later.getByText('Online · 22:30')).toBeInTheDocument()
    expect(later.queryByRole('button', { name: /Seat at/ })).toBeNull()
    fireEvent.click(later.getByRole('button', { name: 'Book B1 at 22:30' }))
    expect(h.act).toHaveBeenLastCalledWith({ kind: 'book', id: 'w2', tableId: 'id-B1' }, expect.anything())

    const called = within(screen.getByTestId('waitlist-entry-w3'))
    expect(called.getByText(/Called 3 min ago · T2/)).toBeInTheDocument()
    expect(called.getByText('No table fits yet.')).toBeInTheDocument()
    expect(called.queryByRole('button', { name: 'Call' })).toBeNull()
    fireEvent.click(called.getByRole('button', { name: 'Remove' }))
    expect(h.act).toHaveBeenLastCalledWith({ kind: 'remove', id: 'w3' }, expect.anything())
  })

  it('stops pointing at a guest once they are called', async () => {
    const { WaitlistPanel } = await import('@/components/floor-plan/WaitlistPanel')
    h.list.data = list([
      entry({ status: 'called', called_at: at(-1), called_table_code: 'T4', fits: [table('T4')] }),
      entry({ id: 'w2', guest_name: 'Neda', fits: [table('B2')] }),
    ])
    render(withIntl(<WaitlistPanel branchId="b1" />))
    expect(screen.getByTestId('waitlist-ready')).toHaveTextContent('A table is free for Neda: B2.')
  })

  it('adds guests at the door', async () => {
    const { WaitlistPanel } = await import('@/components/floor-plan/WaitlistPanel')
    h.list.data = list([])
    render(withIntl(<WaitlistPanel branchId="b1" />))
    expect(screen.getByText('Nobody is waiting.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add guests' }))
    const form = within(screen.getByTestId('waitlist-add-form'))
    fireEvent.click(form.getByRole('button', { name: 'More guests' }))
    fireEvent.change(form.getByLabelText('Name (optional)'), { target: { value: ' Neda ' } })
    fireEvent.click(form.getByRole('button', { name: 'Add to waitlist' }))
    expect(h.add).toHaveBeenCalledWith({ guests: 3, name: 'Neda', phone: '' }, expect.anything())
  })

  it('staff who only look see the list without actions', async () => {
    const { WaitlistPanel } = await import('@/components/floor-plan/WaitlistPanel')
    h.canManage = false
    h.list.data = list([entry({ fits: [table('T4')] })])
    render(withIntl(<WaitlistPanel branchId="b1" />))
    expect(screen.queryByRole('button', { name: 'Add guests' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Seat at/ })).toBeNull()
    expect(screen.getByRole('radio', { name: 'T4 · 4' })).toBeDisabled()
  })
})

describe('the guest', () => {
  const slots = [
    { time: '18:30', status: 'available' as const },
    { time: '19:00', status: 'full' as const },
    { time: '19:30', status: 'full' as const },
  ]

  it('joins the waitlist for a full time', async () => {
    const { WaitlistOffer } = await import('@/components/reservation/WaitlistOffer')
    const getContact = vi.fn().mockResolvedValue({ name: 'Sara', phone: '0912' })
    render(withIntl(
      <WaitlistOffer branchId="b1" date="2026-12-14" guests={2} slots={slots} signedIn getContact={getContact} />,
    ))
    fireEvent.click(screen.getByTestId('waitlist-open'))
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['19:00', '19:30'])
    expect(screen.getByTestId('waitlist-join')).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: '19:30' }))
    fireEvent.click(screen.getByRole('button', { name: 'Join the waitlist for 19:30' }))
    await waitFor(() => expect(h.join).toHaveBeenCalled())
    expect(h.join.mock.calls[0][0]).toEqual({ branchId: 'b1', date: '2026-12-14', time: '19:30', guests: 2, name: 'Sara', phone: '0912' })
    const joined: Partial<MyWaitlistEntry> = { wanted_time: '19:30', position: 2 }
    React.act(() => h.join.mock.calls[0][1].onSuccess(joined))
    expect(screen.getByTestId('waitlist-joined')).toHaveTextContent("You're on the waitlist for 19:30, number 2 in line.")
  })

  it('needs their name and phone first, and an account', async () => {
    const { WaitlistOffer } = await import('@/components/reservation/WaitlistOffer')
    const { rerender } = render(withIntl(
      <WaitlistOffer branchId="b1" date="2026-12-14" guests={2} slots={slots} signedIn getContact={async () => null} />,
    ))
    fireEvent.click(screen.getByTestId('waitlist-open'))
    fireEvent.click(screen.getByRole('radio', { name: '19:00' }))
    fireEvent.click(screen.getByTestId('waitlist-join'))
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith('Enter your name and phone number below first.'))
    expect(h.join).not.toHaveBeenCalled()
    rerender(withIntl(
      <WaitlistOffer branchId="b1" date="2026-12-14" guests={2} slots={slots} signedIn={false} getContact={async () => null} />,
    ))
    expect(screen.getByText('Sign in to join the waitlist.')).toBeInTheDocument()
    expect(screen.getByTestId('waitlist-join')).toBeDisabled()
  })

  it('is not offered when nothing is full', async () => {
    const { WaitlistOffer } = await import('@/components/reservation/WaitlistOffer')
    render(withIntl(
      <WaitlistOffer branchId="b1" date="2026-12-14" guests={2} slots={[slots[0]]} signedIn getContact={async () => null} />,
    ))
    expect(screen.queryByTestId('waitlist-open')).toBeNull()
  })

  it('sees their places in line and leaves', async () => {
    const { MyWaitlist } = await import('@/components/reservation/MyWaitlist')
    h.mine = [
      { ...entry({ id: 'm1', source: 'online', wanted_time: '19:00', wanted_at: at(180) }), branch_name: 'Valiasr', position: 2 },
      { ...entry({ id: 'm2', status: 'called', called_table_code: 'T4' }), branch_name: 'Tajrish', position: 1 },
    ]
    render(withIntl(<MyWaitlist />))
    const first = within(screen.getByTestId('my-waitlist-m1'))
    expect(first.getByText('Valiasr')).toBeInTheDocument()
    expect(first.getByText('Number 2 in line')).toBeInTheDocument()
    expect(within(screen.getByTestId('my-waitlist-m2')).getByRole('status')).toHaveTextContent('Your table T4 is ready')
    fireEvent.click(first.getByRole('button', { name: 'Leave' }))
    expect(h.leave).toHaveBeenCalledWith('m1', expect.anything())
  })

  it('shows nothing without entries', async () => {
    const { MyWaitlist } = await import('@/components/reservation/MyWaitlist')
    const { container } = render(withIntl(<MyWaitlist />))
    expect(container).toBeEmptyDOMElement()
  })
})

describe('mock waitlist', () => {
  it('seeds a branch, adds, seats through the live floor and lets guests join and leave', async () => {
    // The seed sits around "now" (an online guest wanted later today): pin the
    // clock to mid-afternoon so late at night it does not slip into tomorrow.
    vi.useFakeTimers({ toFake: ['Date'] })
    const afternoon = new Date(); afternoon.setHours(14, 0, 0, 0)
    vi.setSystemTime(afternoon)
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'true')
    const { mockWaitlist } = await import('@/lib/mock-waitlist')
    const { mockFloorLive } = await import('@/lib/mock-floor-live')
    mockWaitlist.reset()
    mockFloorLive.reset()
    const first = await mockWaitlist.branch('tenant-samoon-01', 'branch-rest-01')
    expect(first.entries.map((e) => e.guest_name)).toEqual(['Kian Moradi', 'Neda Sohrabi'])
    const added = await mockWaitlist.addWalkIn('branch-rest-01', { guests: 2, name: 'Reza' })
    const listed = await mockWaitlist.branch('tenant-samoon-01', 'branch-rest-01')
    const row = listed.entries.find((e) => e.id === added.id)!
    expect(row.fits.length).toBeGreaterThan(0)
    const seated = await mockWaitlist.seat('t', added.id, [row.fits[0].id])
    expect(seated.status).toBe('seated')
    await expect(mockWaitlist.remove(added.id)).rejects.toThrow('waitlist_entry_closed')
    expect((await mockWaitlist.branch('tenant-samoon-01', 'branch-rest-01')).done).toEqual({ seated: 1 })

    const mine = await mockWaitlist.join({ branchId: 'branch-rest-01', date: '2099-01-01', time: '19:00', guests: 2, name: 'S', phone: '1' })
    expect([mine.position, mine.wanted_time]).toEqual([1, '19:00'])
    await expect(mockWaitlist.join({ branchId: 'branch-rest-01', date: '2099-01-01', time: '20:00', guests: 2, name: 'S', phone: '1' }))
      .rejects.toThrow('waitlist_already_joined')
    expect(await mockWaitlist.mine()).toHaveLength(1)
    await mockWaitlist.leave(mine.id)
    expect(await mockWaitlist.mine()).toHaveLength(0)
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    vi.useRealTimers()
  }, 60_000)
})
