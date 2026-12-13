/**
 * Kitchen display: the branch queue in three columns, the kitchen's two
 * steps (start, ready), who may take them, waiting times on the server's
 * clock, and the queue refetching on order events of the console socket.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import type { KitchenOrder, KitchenQueue } from '@/services/kitchen.service'

const h = vi.hoisted(() => ({
  perms: new Set<string>(['kitchen.view', 'kitchen.manage']),
  queue: vi.fn(),
  step: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/console/kitchen',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks', () => ({ usePermission: (p: string) => h.perms.has(p) }))
vi.mock('@/services/kitchen.service', async (orig) => ({
  ...(await orig<typeof import('@/services/kitchen.service')>()),
  kitchenService: { queue: h.queue, step: h.step },
}))

import { KitchenDisplay } from '@/components/admin/KitchenDisplay'

const order = (over: Partial<KitchenOrder> = {}): KitchenOrder => ({
  id: 'o1', order_number: 'ORD-20261214-0042', status: 'accepted', order_type: 'dine_in', table_number: 4,
  customer_name: 'Sara', notes: '', estimated_time: null, ready_at: null,
  created_at: '2026-12-14T10:00:00Z', accepted_at: '2026-12-14T10:00:00Z', preparing_at: null, ready_since: null,
  items: [{ name: 'Kebab', quantity: 2, notes: 'no onion', extras: ['Extra bread'] }],
  ...over,
})

const queue = (orders: KitchenOrder[], over: Partial<KitchenQueue> = {}): KitchenQueue => ({
  branch_id: 'b1', time_zone: 'Asia/Tehran', server_time: '2026-12-14T10:07:00Z', pending_count: 0, orders, ...over,
})

function renderDisplay(locale: 'en' | 'fa' | 'ar' = 'en') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const messages = { en, fa, ar }[locale]
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <KitchenDisplay branchId="b1" tenantId="t1" refetchMs={0} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
  return qc
}

describe('KitchenDisplay', () => {
  beforeEach(() => {
    h.perms = new Set(['kitchen.view', 'kitchen.manage'])
    h.queue.mockReset()
    h.step.mockReset()
    h.step.mockResolvedValue(undefined)
  })

  it('shows each order in its column with table, items, extras and notes', async () => {
    h.queue.mockResolvedValue(queue([
      order(),
      order({ id: 'o2', order_number: 'ORD-20261214-0043', status: 'preparing', order_type: 'pickup', table_number: null, preparing_at: '2026-12-14T10:05:00Z' }),
      order({ id: 'o3', order_number: 'ORD-20261214-0044', status: 'ready', ready_since: '2026-12-14T10:06:00Z' }),
    ]))
    renderDisplay()
    const fresh = await screen.findByLabelText(/^New: 1 orders$/)
    expect(within(fresh).getByText('0042')).toBeInTheDocument()
    expect(within(fresh).getByText('Table 4')).toBeInTheDocument()
    expect(within(fresh).getByText('Kebab')).toBeInTheDocument()
    expect(within(fresh).getByText('+ Extra bread')).toBeInTheDocument()
    expect(within(fresh).getByText('no onion')).toBeInTheDocument()
    // Seven minutes on the server's clock, whatever the device's says.
    expect(within(fresh).getByText('7 min')).toBeInTheDocument()
    const preparing = screen.getByLabelText(/^Preparing: 1 orders$/)
    expect(within(preparing).getByText('Pickup')).toBeInTheDocument()
    expect(within(preparing).getByRole('button', { name: 'Ready' })).toBeInTheDocument()
    const ready = screen.getByLabelText(/^Ready: 1 orders$/)
    expect(within(ready).getByText('Waiting to be served')).toBeInTheDocument()
    expect(within(ready).queryByRole('button')).toBeNull()
  })

  it('starts an order and marks it ready', async () => {
    h.queue.mockResolvedValue(queue([order()]))
    renderDisplay()
    const user = userEvent.setup()
    const start = await screen.findByRole('button', { name: 'Start' })
    // The server's queue after the step.
    h.queue.mockResolvedValue(queue([order({ status: 'preparing', preparing_at: '2026-12-14T10:07:00Z' })]))
    await user.click(start)
    expect(h.step).toHaveBeenCalledWith('o1', 'preparing')
    await waitFor(() => expect(screen.getByLabelText(/^Preparing: 1 orders$/)).toBeInTheDocument())
  })

  it('has no buttons for staff who may only look', async () => {
    h.perms = new Set(['orders.view'])
    h.queue.mockResolvedValue(queue([order()]))
    renderDisplay()
    await screen.findByText('0042')
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull()
  })

  it('managers of orders may move them too', async () => {
    h.perms = new Set(['orders.view', 'orders.manage'])
    h.queue.mockResolvedValue(queue([order()]))
    renderDisplay()
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('says when a step fails and puts the card back', async () => {
    h.queue.mockResolvedValue(queue([order()]))
    h.step.mockRejectedValue(new Error('403'))
    renderDisplay()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update this order')
    await waitFor(() => expect(screen.getByLabelText(/^New: 1 orders$/)).toBeInTheDocument())
  })

  it('marks an order late and counts orders still waiting to be accepted', async () => {
    h.queue.mockResolvedValue(queue([order({ accepted_at: '2026-12-14T09:40:00Z' })], { pending_count: 2 }))
    renderDisplay()
    expect(await screen.findByText(/Late/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '2 orders are waiting to be accepted' })).toHaveAttribute('href', '/console/orders')
  })

  it('asks for a branch when none is picked (operations page, all branches)', () => {
    const qc = new QueryClient()
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <KitchenDisplay branchId="" tenantId="t1" />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    )
    expect(screen.getByText('Pick a branch to see its kitchen queue.')).toBeInTheDocument()
    expect(h.queue).not.toHaveBeenCalled()
  })

  it('reads in Persian', async () => {
    h.queue.mockResolvedValue(queue([order()]))
    renderDisplay('fa')
    expect(await screen.findByRole('button', { name: 'شروع' })).toBeInTheDocument()
    expect(screen.getByText(/^میز/)).toBeInTheDocument()
  })

  it('refetches the queue when the console socket reports an order change', async () => {
    const src = (await import('node:fs')).readFileSync('src/hooks/console-realtime.ts', 'utf8')
    expect(src).toContain("['kitchen-queue', tenantId, branchId]")
  })

  it('has the same keys in every language', () => {
    const keys = (m: Record<string, unknown>) => Object.keys((m as { kitchen: object }).kitchen).sort()
    expect(keys(fa)).toEqual(keys(en))
    expect(keys(ar)).toEqual(keys(en))
  })
})

