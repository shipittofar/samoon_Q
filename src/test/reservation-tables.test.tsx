/**
 * Phase 4: reservations booked by floor plan table. The free tables guests may
 * choose, the customer changing their own reservation, and staff seating it.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import en from '@/i18n/locales/en.json'
import type { Reservation } from '@/types'
import type { FreeTable, TableOption } from '@/services/reservation-tables.service'

const h = vi.hoisted(() => ({
  get: vi.fn(), put: vi.fn(), patch: vi.fn(), post: vi.fn(),
  options: [] as unknown[], setTables: vi.fn(), change: vi.fn(),
  slots: [] as unknown[], tables: [] as unknown[], canManage: true,
}))
vi.mock('@/services/axios.instance', () => ({ default: { get: h.get, put: h.put, patch: h.patch, post: h.post } }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

function withIntl(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return (
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
    </QueryClientProvider>
  )
}

const free = (code: string, over: Partial<FreeTable> = {}): FreeTable => ({
  id: `id-${code}`, code, name: '', kind: 'table', seats: 4, tags: [], floor_name: 'Ground', area_name: '', ...over,
})

const reservation = (over: Partial<Reservation> = {}): Reservation => ({
  id: 'r1', branch_id: 'b1', date: '2026-12-20', time: '19:00', guests: 2, name: 'Sara', phone_number: '0912',
  status: 'confirmed', can_cancel: true, can_edit: true, created_at: '2026-12-01T10:00:00Z',
  tables: [{ id: 'id-T2', code: 'T2', name: '', seats: 2, floor_name: 'Ground', area_name: '' }],
  ...over,
})

describe('reservation tables API', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    for (const fn of [h.get, h.put, h.patch]) fn.mockReset()
  })

  it('asks the server for free tables and sends the customer’s changes', async () => {
    const { reservationTablesService: svc } = await import('@/services/reservation-tables.service')
    h.get.mockResolvedValue({ data: [] })
    await svc.freeTables('b1', '2026-12-20', '19:00', 4)
    expect(h.get).toHaveBeenLastCalledWith('/reservations/available-tables/', {
      params: { branch_id: 'b1', date: '2026-12-20', time: '19:00', guests: 4 },
    })
    await svc.changeSlots('r1', '2026-12-20', 4)
    expect(h.get).toHaveBeenLastCalledWith('/reservations/r1/change-slots/', { params: { date: '2026-12-20', guests: 4 } })
    await svc.changeTables('r1', '2026-12-20', '19:30', 4)
    expect(h.get).toHaveBeenLastCalledWith('/reservations/r1/change-tables/', {
      params: { date: '2026-12-20', time: '19:30', guests: 4 },
    })

    h.patch.mockResolvedValue({
      data: {
        id: 'r1', branch_id: 'b1', guest_name: 'Sara', guest_phone: '0912', party_size: 4, reserved_at: '',
        local_date: '2026-12-20', local_time: '19:30', status: 'confirmed', can_edit: true, created_at: '',
        tables: [{ id: 'id-T4', code: 'T4', name: '', seats: 4, floor_name: 'Ground', area_name: '' }],
      },
    })
    const changed = await svc.changeMine('r1', { guests: 4, time: '19:30', table_id: null })
    expect(h.patch).toHaveBeenCalledWith('/reservations/r1/', { time: '19:30', table_id: null, party_size: 4 })
    expect([changed.guests, changed.tables?.[0].code, changed.can_edit]).toEqual([4, 'T4', true])

    h.put.mockResolvedValue({ data: { ...h.patch.mock.results[0], tables: [] } })
    await svc.setTables('t1', 'r1', ['a', 'b'])
    expect(h.put).toHaveBeenCalledWith('/reservations/console-reservations/tenants/t1/r1/tables/', { table_ids: ['a', 'b'] })
  })

  it('knows the refusals a customer can act on', async () => {
    const { changeRefusal } = await import('@/services/reservation-tables.service')
    const err = (code: string) => ({ response: { data: { error: { code } } } })
    expect(changeRefusal(err('reservation_table_unavailable'))).toBe('reservation_table_unavailable')
    expect(changeRefusal(err('something_else'))).toBeUndefined()
  })
})

describe('what the customer changed', () => {
  // A cold import of the modal (and the map it brings) can outlast the test timeout.
  beforeAll(async () => { await import('@/components/reservation/ChangeReservationModal') }, 120_000)

  it('sends only the differences, and a table only when another one is chosen', async () => {
    const { reservationChanges } = await import('@/components/reservation/ChangeReservationModal')
    const r = reservation()
    const same = { date: r.date, time: r.time, guests: 2, tableId: 'id-T2', notes: '' }
    expect(reservationChanges(r, same)).toEqual({})
    expect(reservationChanges(r, { ...same, tableId: null })).toEqual({})
    expect(reservationChanges(r, { ...same, guests: 4, tableId: 'id-T4', time: '20:00' }))
      .toEqual({ guests: 4, table_id: 'id-T4', time: '20:00' })
    expect(reservationChanges(r, { ...same, notes: 'Birthday' })).toEqual({ notes: 'Birthday' })
  })
})

describe('choosing a table', () => {
  it('shows nothing at a branch without tables, and chooses nothing for the guest', async () => {
    const { TableChoice } = await import('@/components/reservation/TableChoice')
    const onChange = vi.fn()
    const { rerender } = render(withIntl(<TableChoice tables={[]} loading={false} value={undefined} onChange={onChange} />))
    expect(screen.queryByRole('radiogroup')).toBeNull()

    rerender(withIntl(
      <TableChoice tables={[free('A-1', { seats: 2, tags: ['window'], area_name: 'Terrace' }), free('A-2')]} loading={false} value={undefined} onChange={onChange} />,
    ))
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false'])
    expect(within(radios[1]).getByText('2 seats')).toBeInTheDocument()
    expect(within(radios[1]).getByText('By the window')).toBeInTheDocument()
    expect(within(radios[1]).getByText('Terrace · Ground')).toBeInTheDocument()
    await userEvent.click(radios[2])
    expect(onChange).toHaveBeenCalledWith('id-A-2')
    // "Any free table" is a choice of its own.
    await userEvent.click(radios[0])
    expect(onChange).toHaveBeenLastCalledWith(null)
    rerender(withIntl(<TableChoice tables={[free('A-1')]} loading={false} value={null} onChange={onChange} />))
    expect(screen.getByTestId('table-choice-any')).toHaveAttribute('aria-checked', 'true')
  })

  it('labels a reservation’s tables', async () => {
    const { tableLabel } = await import('@/components/reservation/TableChoice')
    const t = (key: string, values?: Record<string, string | number>) => `${key}:${values?.code}`
    expect(tableLabel(t, [reservation().tables![0], { ...reservation().tables![0], code: 'T3' }])).toBe('label:T2 + label:T3')
  })
})

vi.mock('@/hooks/reservation-tables', () => ({
  useReservationTableOptions: () => ({ data: h.options, isLoading: false, isError: false, refetch: vi.fn() }),
  useSetReservationTables: () => ({ mutate: h.setTables, isPending: false }),
  useChangeReservation: () => ({ mutate: h.change, isPending: false }),
  useChangeSlots: () => ({ data: h.slots, isLoading: false, isError: false }),
  useChangeTables: () => ({ data: h.tables, isLoading: false }),
}))
vi.mock('@/hooks', () => ({ usePermission: () => h.canManage }))
vi.mock('@/components/ui/DateField', () => ({
  DateField: ({ label, value }: { label: string; value: string }) => <span>{label}: {value}</span>,
}))

const option = (code: string, over: Partial<TableOption> = {}): TableOption => ({
  id: `id-${code}`, code, name: '', kind: 'table', seats: 4, min_party: 1, max_party: 4, bookable: true,
  floor_id: 'f1', floor_name: 'Ground', area_name: '', suits: true, free: true, selected: false, ...over,
})

describe('staff seating a reservation', () => {
  beforeEach(() => {
    h.setTables.mockReset()
    h.canManage = true
  })

  it('joins tables, never a taken one, and says when seats are short', async () => {
    const { ReservationTables, seatsShort } = await import('@/components/admin/ReservationTables')
    h.options = [
      option('T2', { seats: 2, selected: true }),
      option('T4', { free: false }),
      option('VIP', { seats: 8, bookable: false, max_party: 8 }),
    ]
    render(withIntl(<ReservationTables reservation={reservation({ guests: 6 })} />))
    expect(screen.getByTestId('reservation-table-codes')).toHaveTextContent('T2')
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(screen.getByTestId('table-option-T4')).getByRole('checkbox')).toBeDisabled()
    expect(within(screen.getByTestId('table-option-VIP')).getByText('Not online')).toBeInTheDocument()
    expect(within(dialog).getByRole('status')).toHaveTextContent('4 guests have no seat at these tables.')

    await userEvent.click(within(screen.getByTestId('table-option-VIP')).getByRole('checkbox'))
    expect(within(dialog).queryByRole('status')).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(h.setTables).toHaveBeenCalledWith({ id: 'r1', tableIds: ['id-T2', 'id-VIP'] }, expect.anything())
    expect(seatsShort(h.options as TableOption[], new Set(['id-T2']), 6)).toBe(4)
  })

  it('staff who may not manage reservations only see the tables', async () => {
    const { ReservationTables } = await import('@/components/admin/ReservationTables')
    h.canManage = false
    render(withIntl(<ReservationTables reservation={reservation({ tables: [] })} />))
    expect(screen.getByText('No table yet')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('the customer changing a reservation', () => {
  beforeEach(() => {
    h.change.mockReset()
    h.slots = [{ time: '19:00', status: 'available' }, { time: '19:30', status: 'available' }, { time: '20:00', status: 'full' }]
    h.tables = [free('T2', { seats: 2 }), free('T4')]
  })

  it('keeps their table, and saves a new time and table', async () => {
    const { ChangeReservationModal } = await import('@/components/reservation/ChangeReservationModal')
    const onClose = vi.fn()
    render(withIntl(<ChangeReservationModal reservation={reservation()} onClose={onClose} />))
    const save = screen.getByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()
    // The list shows once the branch's (empty) floor plan has been read.
    expect(await screen.findByTestId('table-choice-T2')).toHaveAttribute('aria-checked', 'true')

    await userEvent.click(screen.getByRole('button', { name: /19:30/ }))
    await userEvent.click(screen.getByTestId('table-choice-T4'))
    await userEvent.click(screen.getByRole('button', { name: 'More guests' }))
    expect(screen.getByTestId('change-guests')).toHaveTextContent('3')
    await userEvent.click(save)
    expect(h.change).toHaveBeenCalledWith(
      { id: 'r1', changes: { time: '19:30', guests: 3, table_id: 'id-T4' } },
      expect.anything(),
    )
    h.change.mock.calls[0][1].onSuccess()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('tells why the business refused', async () => {
    const toast = (await import('react-hot-toast')).default
    const { ChangeReservationModal } = await import('@/components/reservation/ChangeReservationModal')
    render(withIntl(<ChangeReservationModal reservation={reservation()} onClose={vi.fn()} />))
    await userEvent.click(screen.getByRole('button', { name: 'More guests' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    h.change.mock.calls[0][1].onError({ response: { data: { error: { code: 'reservation_time_unavailable' } } } })
    expect(toast.error).toHaveBeenCalledWith(en.dashboard.changeReservation.refusal.reservation_time_unavailable)
  })
})
