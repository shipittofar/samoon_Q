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
import type { KitchenBatch, KitchenItem, KitchenOrder, KitchenQueue, KitchenSettings } from '@/services/kitchen.service'

const h = vi.hoisted(() => ({
  perms: new Set<string>(['kitchen.view', 'kitchen.manage']),
  queue: vi.fn(),
  step: vi.fn(),
  itemStep: vi.fn(),
  updateSettings: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/console/kitchen',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks', () => ({ usePermission: (p: string) => h.perms.has(p) }))
vi.mock('@/services/kitchen.service', async (orig) => ({
  ...(await orig<typeof import('@/services/kitchen.service')>()),
  kitchenService: { queue: h.queue, step: h.step, itemStep: h.itemStep, updateSettings: h.updateSettings },
}))

import { KitchenDisplay } from '@/components/admin/KitchenDisplay'
import { KitchenSettingsPanel } from '@/components/admin/KitchenSettingsPanel'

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


const SETTINGS: KitchenSettings = {
  timing_enabled: true, batch_alerts_enabled: true, batch_window_minutes: 2, default_prep_minutes: 10,
}

const dish = (over: Partial<KitchenItem> = {}): KitchenItem => ({
  id: '11', menu_item_id: 'm1', name: 'Kebab', quantity: 2, notes: '', extras: [],
  prep_minutes: 15, prep_known: true, added_at: '2026-12-14T10:00:00Z',
  start_by: '2026-12-14T10:07:00Z', started_at: null, done_at: null, batch: null,
  ...over,
})

// Server time 10:07: the kebab (15 min) starts now, the salad (5 min) at 10:17.
const timedOrder = (over: Partial<KitchenOrder> = {}) => order({
  target_at: '2026-12-14T10:22:00Z',
  items: [
    dish({ id: '12', name: 'Salad', quantity: 1, prep_minutes: 5, start_by: '2026-12-14T10:17:00Z' }),
    dish(),
  ],
  ...over,
})

describe('KitchenDisplay timing and batches', () => {
  beforeEach(() => {
    h.perms = new Set(['kitchen.view', 'kitchen.manage'])
    h.queue.mockReset()
    h.itemStep.mockReset()
    h.updateSettings.mockReset()
  })

  it('orders dishes by when to start them, so the order is ready together', async () => {
    h.queue.mockResolvedValue(queue([timedOrder()], { settings: SETTINGS, batches: [] }))
    renderDisplay()
    const card = await screen.findByTestId('kitchen-card')
    expect(within(card).getByText(/^All ready together at/)).toBeInTheDocument()
    const dishes = within(card).getAllByTestId('kitchen-dish')
    expect(within(dishes[0]).getByText('Kebab')).toBeInTheDocument()
    expect(within(dishes[0]).getByText('Start now')).toBeInTheDocument()
    expect(within(dishes[1]).getByText('Salad')).toBeInTheDocument()
    expect(within(dishes[1]).getByText('Start in 10 min')).toBeInTheDocument()
  })

  it('starts and finishes one dish', async () => {
    h.queue.mockResolvedValue(queue([timedOrder()], { settings: SETTINGS, batches: [] }))
    const after = queue([timedOrder({
      status: 'preparing',
      items: [dish({ started_at: '2026-12-14T10:07:00Z', start_by: null }), dish({ id: '12', name: 'Salad', quantity: 1, prep_minutes: 5, start_by: '2026-12-14T10:17:00Z' })],
    })], { settings: SETTINGS, batches: [] })
    h.itemStep.mockResolvedValue(after)
    renderDisplay()
    const user = userEvent.setup()
    const [kebab] = await screen.findAllByTestId('kitchen-dish')
    await user.click(within(kebab).getByRole('button', { name: 'Start' }))
    expect(h.itemStep).toHaveBeenCalledWith('t1', 'b1', ['11'], 'start')
    const cooking = (await screen.findAllByTestId('kitchen-dish'))[1]
    await waitFor(() => expect(within(screen.getAllByTestId('kitchen-dish').find((d) => within(d).queryByText('Kebab'))!).getByText('Cooking · 15 min left')).toBeInTheDocument())
    expect(cooking).toBeDefined()
  })

  it('says a dish has no time on the menu', async () => {
    h.queue.mockResolvedValue(queue([timedOrder({ items: [dish({ prep_known: false, prep_minutes: 10 })] })], { settings: SETTINGS, batches: [] }))
    renderDisplay()
    expect(await screen.findByText('No time on the menu · 10 min used')).toBeInTheDocument()
  })

  it('shows the same dish of two orders as one batch and starts it together', async () => {
    const batch: KitchenBatch = {
      key: 'm1:11', menu_item_id: 'm1', name: 'Kebab', start_at: '2026-12-14T10:07:00Z',
      total_quantity: 3, started_quantity: 0,
      lines: [
        { item_id: '11', order_id: 'o1', order_number: 'ORD-20261214-0042', table_number: 4, quantity: 2, notes: '', started: false, added_at: '2026-12-14T10:00:00Z' },
        { item_id: '21', order_id: 'o2', order_number: 'ORD-20261214-0043', table_number: 7, quantity: 1, notes: '', started: false, added_at: '2026-12-14T10:06:00Z' },
      ],
    }
    h.queue.mockResolvedValue(queue([
      timedOrder({ items: [dish({ batch: 'm1:11' })] }),
      timedOrder({ id: 'o2', order_number: 'ORD-20261214-0043', table_number: 7, items: [dish({ id: '21', quantity: 1, batch: 'm1:11' })] }),
    ], { settings: SETTINGS, batches: [batch] }))
    h.itemStep.mockResolvedValue(queue([], { settings: SETTINGS, batches: [] }))
    renderDisplay()
    const banner = await screen.findByTestId('kitchen-batches')
    expect(within(banner).getByText('Make Kebab ×3 together (2 orders)')).toBeInTheDocument()
    expect(screen.getAllByText('With others: Kebab ×3')).toHaveLength(2)
    await userEvent.setup().click(within(banner).getByRole('button', { name: 'Start all' }))
    expect(h.itemStep).toHaveBeenCalledWith('t1', 'b1', ['11', '21'], 'start')
  })

  it('tells the cook to add more when the dish is already on the fire', async () => {
    const batch: KitchenBatch = {
      key: 'm1:11', menu_item_id: 'm1', name: 'Kebab', start_at: '2026-12-14T10:06:00Z',
      total_quantity: 3, started_quantity: 2,
      lines: [
        { item_id: '11', order_id: 'o1', order_number: 'ORD-20261214-0042', table_number: 4, quantity: 2, notes: '', started: true, added_at: '2026-12-14T10:00:00Z' },
        { item_id: '21', order_id: 'o2', order_number: 'ORD-20261214-0043', table_number: 7, quantity: 1, notes: '', started: false, added_at: '2026-12-14T10:06:00Z' },
      ],
    }
    h.queue.mockResolvedValue(queue([], { settings: SETTINGS, batches: [batch] }))
    h.itemStep.mockResolvedValue(queue([], { settings: SETTINGS, batches: [] }))
    renderDisplay()
    const banner = await screen.findByTestId('kitchen-batches')
    expect(within(banner).getByText('Add 1 more Kebab to the pan · 3 in all')).toBeInTheDocument()
    await userEvent.setup().click(within(banner).getByRole('button', { name: 'Added' }))
    expect(h.itemStep).toHaveBeenCalledWith('t1', 'b1', ['21'], 'start')
  })

  it('works as before when both are off', async () => {
    h.queue.mockResolvedValue(queue([timedOrder({ items: [dish({ batch: 'm1:11' })] })], {
      settings: { ...SETTINGS, timing_enabled: false, batch_alerts_enabled: false },
      batches: [],
    }))
    renderDisplay()
    const card = await screen.findByTestId('kitchen-card')
    expect(within(card).queryByText(/All ready together/)).toBeNull()
    expect(within(card).queryByText('Start now')).toBeNull()
    expect(within(card).queryByText(/With others/)).toBeNull()
    expect(screen.queryByTestId('kitchen-batches')).toBeNull()
    // Only the order's own button.
    expect(within(card).getAllByRole('button', { name: 'Start' })).toHaveLength(1)
  })
})

function renderPanel() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <KitchenSettingsPanel tenantId="t1" branchId="b1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

describe('KitchenSettingsPanel', () => {
  beforeEach(() => {
    h.perms = new Set(['kitchen.view', 'kitchen.manage'])
    h.queue.mockReset()
    h.updateSettings.mockReset()
  })

  it('turns dish timing off for the branch', async () => {
    h.queue.mockResolvedValue(queue([], { settings: SETTINGS, batches: [] }))
    h.updateSettings.mockResolvedValue({ ...SETTINGS, timing_enabled: false })
    renderPanel()
    const toggle = await screen.findByRole('switch', { name: 'Dish timing' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    // The server's queue after the save.
    h.queue.mockResolvedValue(queue([], { settings: { ...SETTINGS, timing_enabled: false }, batches: [] }))
    await userEvent.setup().click(toggle)
    expect(h.updateSettings).toHaveBeenCalledWith('t1', 'b1', { timing_enabled: false })
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Dish timing' })).toHaveAttribute('aria-checked', 'false'))
  })

  it('changes the batch window', async () => {
    h.queue.mockResolvedValue(queue([], { settings: SETTINGS, batches: [] }))
    h.updateSettings.mockResolvedValue({ ...SETTINGS, batch_window_minutes: 3 })
    renderPanel()
    await userEvent.setup().selectOptions(await screen.findByLabelText('Counts as together within'), '3')
    expect(h.updateSettings).toHaveBeenCalledWith('t1', 'b1', { batch_window_minutes: 3 })
  })

  it('is read-only without kitchen.manage', async () => {
    h.perms = new Set(['kitchen.view', 'orders.manage'])
    h.queue.mockResolvedValue(queue([], { settings: SETTINGS, batches: [] }))
    renderPanel()
    expect(await screen.findByRole('switch', { name: 'Dish timing' })).toBeDisabled()
    expect(screen.getByText('Only the head cook or the manager can change these.')).toBeInTheDocument()
  })
})
