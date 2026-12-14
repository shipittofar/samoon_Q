/**
 * Live operations board: the branch's counts, open orders by status and
 * today's reservations, ages on the server's clock, and the board
 * refetching on order, reservation and waitlist events of the console socket.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import fs from 'fs'
import path from 'path'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import type { BoardOrder, BoardReservation, OperationsBoard } from '@/services/operations-board.service'

const h = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/console/operations',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/services/operations-board.service', async (orig) => ({
  ...(await orig<typeof import('@/services/operations-board.service')>()),
  operationsBoardService: { get: h.get },
}))

import { LiveOperationsBoard } from '@/components/admin/LiveOperationsBoard'

const order = (over: Partial<BoardOrder> = {}): BoardOrder => ({
  id: 'o1', order_number: 'ORD-20261214-0042', status: 'preparing', order_type: 'dine_in', table_number: 4,
  table_label: '', customer_name: 'Sara', item_count: 3, items: [{ name: 'Kebab', quantity: 2 }, { name: 'Tea', quantity: 1 }],
  payment_status: 'pending', estimated_time: null, created_at: '2026-12-14T10:00:00Z', accepted_at: '2026-12-14T10:00:00Z',
  status_since: '2026-12-14T10:00:00Z', late: false, ...over,
})

const reservation = (over: Partial<BoardReservation> = {}): BoardReservation => ({
  id: 'r1', guest_name: 'Ali', party_size: 4, reserved_at: '2026-12-14T10:20:00Z', ends_at: '2026-12-14T12:20:00Z',
  status: 'confirmed', source: 'online', tables: ['T2'], notes: '', late: false, arriving_soon: true, ...over,
})

const board = (over: Partial<OperationsBoard> = {}): OperationsBoard => ({
  branch_id: 'b1', time_zone: 'Asia/Tehran', server_time: '2026-12-14T10:07:00Z', day: '2026-12-14',
  stats: {
    open_orders: 2, pending_orders: 1, late_orders: 1, orders_today: 14, completed_today: 11, cancelled_today: 1,
    avg_prep_minutes: 16, reservations_today: 6, guests_expected: 9, seated_now: 1, no_shows_today: 0,
    late_reservations: 1, waitlist_groups: 2, waitlist_guests: 5,
  },
  orders: [
    order(),
    order({ id: 'o2', order_number: 'ORD-20261214-0043', status: 'pending', order_type: 'pickup', table_number: null,
      accepted_at: null, status_since: '2026-12-14T09:50:00Z', late: true }),
  ],
  reservations: [
    reservation(),
    reservation({ id: 'r2', guest_name: 'Mina', status: 'confirmed', reserved_at: '2026-12-14T09:40:00Z', late: true, arriving_soon: false }),
    reservation({ id: 'r3', guest_name: 'Omid', status: 'seated', tables: [], arriving_soon: false }),
  ],
  ...over,
})

function renderBoard(locale: 'en' | 'fa' | 'ar' = 'en', branchId = 'b1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const messages = { en, fa, ar }[locale]
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <LiveOperationsBoard tenantId="t1" branchId={branchId} refetchMs={0} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

describe('LiveOperationsBoard', () => {
  beforeEach(() => {
    h.get.mockReset()
  })

  it('shows the counts of the branch day', async () => {
    h.get.mockResolvedValue(board())
    renderBoard()
    await screen.findAllByTestId('board-stat')
    expect(h.get).toHaveBeenCalledWith('t1', 'b1')
    expect(screen.getByText('1 waiting to be accepted')).toBeInTheDocument()
    expect(screen.getByText('11 done · 1 cancelled')).toBeInTheDocument()
    expect(screen.getByText('16 min')).toBeInTheDocument()
    expect(screen.getByText('9 guests to come · 1 seated')).toBeInTheDocument()
    expect(screen.getByText('5 guests')).toBeInTheDocument()
  })

  it('puts open orders in their status column, with ages on the server clock', async () => {
    h.get.mockResolvedValue(board())
    renderBoard()
    const preparing = await screen.findByTestId('board-column-preparing')
    const cooking = within(preparing).getByRole('link', { name: 'Order 0042' })
    expect(cooking).toHaveAttribute('href', '/console/orders/o1')
    expect(within(cooking).getByText('Table 4')).toBeInTheDocument()
    expect(within(cooking).getByText('2× Kebab، 1× Tea')).toBeInTheDocument()
    // Seven minutes on the server's clock, whatever the device's says.
    expect(within(cooking).getByText('7 min')).toBeInTheDocument()
    const pending = screen.getByTestId('board-column-pending')
    expect(within(pending).getByText('Pickup')).toBeInTheDocument()
    expect(within(pending).getByText('Late · 17 min')).toBeInTheDocument()
    expect(within(screen.getByTestId('board-column-ready')).getByText('None')).toBeInTheDocument()
  })

  it('lists reservations to come and seated, flagging late and soon', async () => {
    h.get.mockResolvedValue(board())
    renderBoard()
    const rows = await screen.findAllByTestId('board-reservation')
    expect(rows).toHaveLength(3)
    expect(screen.getByText('Coming up (2)')).toBeInTheDocument()
    expect(screen.getByText('Seated now (1)')).toBeInTheDocument()
    const ali = rows.find((r) => within(r).queryByText('Ali'))!
    expect(within(ali).getByText('Arriving soon')).toBeInTheDocument()
    expect(within(ali).getByText('4 guests · Table T2')).toBeInTheDocument()
    // 10:20 UTC on the branch's clock (Tehran, +3:30).
    expect(within(ali).getByText(/13:50/)).toBeInTheDocument()
    const mina = rows.find((r) => within(r).queryByText('Mina'))!
    expect(within(mina).getByText('Not arrived')).toBeInTheDocument()
  })

  it('shows a dash before any order is ready today', async () => {
    h.get.mockResolvedValue(board({ stats: { ...board().stats, avg_prep_minutes: null } }))
    renderBoard()
    expect(await screen.findByText('—')).toBeInTheDocument()
  })

  it('asks for a branch when none is picked, without loading', () => {
    renderBoard('en', '')
    expect(screen.getByText(/Pick a branch/)).toBeInTheDocument()
    expect(h.get).not.toHaveBeenCalled()
  })

  it('says when the board cannot load, and retries', async () => {
    h.get.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(board())
    renderBoard()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not load live operations.')
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('board-column-preparing')).toBeInTheDocument()
  })

  it('reads in Persian', async () => {
    h.get.mockResolvedValue(board())
    renderBoard('fa')
    expect(await screen.findByText('سفارش‌های دیرشده')).toBeInTheDocument()
    expect(screen.getByText('به‌زودی می‌رسد')).toBeInTheDocument()
  })
})

describe('Live operations wiring', () => {
  const src = (rel: string) => fs.readFileSync(path.resolve('src', rel), 'utf-8')

  it('the console socket refetches the board on order, reservation and waitlist events', () => {
    const s = src('hooks/console-realtime.ts')
    const count = (s.match(/\['operations-board', tenantId, branchId\]/g) ?? []).length
    expect(count).toBe(3)
  })

  it('the page reads the real branch board', () => {
    expect(src('services/operations-board.service.ts')).toContain('ENDPOINTS.ORDERS.LIVE_BOARD')
    expect(src('services/endpoints.ts')).toContain('/live/`')
  })

  it('has the same keys in every language', () => {
    const keys = (m: Record<string, unknown>) => Object.keys(m.operations as object).sort()
    expect(keys(fa)).toEqual(keys(en))
    expect(keys(ar)).toEqual(keys(en))
  })
})
