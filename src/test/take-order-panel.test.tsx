/**
 * A waiter takes an order from the branch's menu: items (with extras), table,
 * customer by phone or a walk-in name, cash or card; or adds to an open order.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import type { MenuItem } from '@/types'

const GROUPS = [
  { id: 'size', branch_id: 'b1', name: 'Size', selection_type: 'single', required: true, min_selection: 0, max_selection: 1, order: 0, is_active: true },
]
const getBranchMenu = vi.fn()
const takeOrder = vi.fn()
const findCustomer = vi.fn()
const addItems = vi.fn()
vi.mock('@/services/staff-order.service', () => ({
  staffOrderService: {
    getBranchMenu: (...a: unknown[]) => getBranchMenu(...a),
    takeOrder: (...a: unknown[]) => takeOrder(...a),
    findCustomer: (...a: unknown[]) => findCustomer(...a),
    addItems: (...a: unknown[]) => addItems(...a),
  },
}))
vi.mock('@/hooks', () => ({
  useCategories: () => ({ data: [{ id: 'c1', name: 'Mains' }, { id: 'c2', name: 'Drinks' }] }),
  useExtraGroups: () => ({ data: GROUPS }),
}))

import { TakeOrderPanel } from '@/components/admin/orders/TakeOrderPanel'

const item = (over: Partial<MenuItem>): MenuItem => ({
  id: 'x', branch_id: 'b1', category_id: 'c1', name: 'X', slug: 'x', description: '', price: 100, image: '',
  preparation_time: 0, rating: 0, rating_count: 0, available: true, is_active: true, currency: 'IRT', ...over,
} as MenuItem)

const MENU = [
  item({ id: 'kebab', name: 'Kebab', price: 100, extras: [{ id: 'bread', name: 'Extra bread', price: 5, available: true }] }),
  item({ id: 'tea', name: 'Tea', price: 20, category_id: 'c2' }),
  item({ id: 'soup', name: 'Soup', price: 30, available: false }),
]

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en}>{ui}</NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

describe('TakeOrderPanel', () => {
  beforeEach(() => {
    getBranchMenu.mockReset().mockResolvedValue(MENU)
    takeOrder.mockReset()
    findCustomer.mockReset()
    addItems.mockReset()
  })

  it('does not add a dish before its size is chosen, and keeps one size', async () => {
    getBranchMenu.mockResolvedValue([item({
      id: 'pizza', name: 'Pizza', extra_group_ids: ['size'],
      extras: [
        { id: 's', name: 'Small', price: 0, available: true, group_id: 'size' },
        { id: 'l', name: 'Large', price: 50, available: true, group_id: 'size' },
      ],
    })])
    takeOrder.mockResolvedValue({ id: 'o1', order_number: 'ORD-1', total: 150 })
    wrap(<TakeOrderPanel tenantId="t1" branchId="b1" canTakePayment />)
    await userEvent.click(await screen.findByRole('button', { name: 'Add Pizza' }))
    const dialog = screen.getByRole('dialog')
    const add = within(dialog).getByRole('button', { name: 'Add' })
    expect(add).toBeDisabled()
    await userEvent.click(within(dialog).getByLabelText(/Small/))
    await userEvent.click(within(dialog).getByLabelText(/Large/))
    expect(within(dialog).getByLabelText(/Small/)).not.toBeChecked()
    expect(add).toBeEnabled()
  })

  it('takes a table order with extras, a line note and a customer found by phone', async () => {
    findCustomer.mockResolvedValue({ id: 'u1', name: 'Mina K.' })
    takeOrder.mockResolvedValue({ id: 'o1', order_number: 'ORD-1', total: 258.75 })
    wrap(<TakeOrderPanel tenantId="t1" branchId="b1" canTakePayment />)
    await userEvent.click(await screen.findByRole('button', { name: 'Add Kebab' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('checkbox'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add Kebab' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Add' }))  // same extras → same line, ×2
    expect(screen.getByRole('button', { name: 'Soup is unavailable' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Drinks' }))
    expect(screen.queryByRole('button', { name: 'Add Kebab' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add Tea' }))
    await userEvent.type(screen.getByLabelText('Note for Kebab'), 'no onion')

    await userEvent.click(screen.getByRole('button', { name: 'Send to kitchen' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the table number.')
    await userEvent.type(screen.getByLabelText('Table number'), '4')
    await userEvent.type(screen.getByLabelText('Customer (optional)'), '09121234567')
    await userEvent.click(screen.getByRole('button', { name: 'Find' }))
    expect(await screen.findByText(/Mina K\./)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Card' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Paid now' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send to kitchen' }))

    expect(await screen.findByText('Order \u2066ORD-1\u2069 taken')).toBeInTheDocument()
    expect(findCustomer).toHaveBeenCalledWith('t1', 'b1', '09121234567')
    expect(takeOrder).toHaveBeenCalledWith('t1', 'b1', {
      order_type: 'dine_in', table_number: 4, payment_method: 'card', paid: true, customer_id: 'u1', guest_name: '', notes: '',
      items: [
        { menu_item_id: 'kebab', quantity: 2, extras: ['bread'], notes: 'no onion' },
        { menu_item_id: 'tea', quantity: 1, extras: [], notes: '' },
      ],
    })
  })

  it('a pickup for a walk-in, and no "paid" without the payment permission', async () => {
    takeOrder.mockResolvedValue({ id: 'o2', order_number: 'ORD-2', total: 20 })
    wrap(<TakeOrderPanel tenantId="t1" branchId="b1" canTakePayment={false} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Add Tea' }))
    await userEvent.click(screen.getByRole('button', { name: 'Pickup' }))
    expect(screen.queryByLabelText('Table number')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Paid now' })).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Name (walk-in customer)'), 'Reza')
    await userEvent.click(screen.getByRole('button', { name: 'Send to kitchen' }))
    await screen.findByText('Order \u2066ORD-2\u2069 taken')
    expect(takeOrder.mock.calls[0][2]).toMatchObject({ order_type: 'pickup', table_number: null, paid: false, customer_id: null, guest_name: 'Reza' })
  })

  it('adds items to an open order and shows the server reason when refused', async () => {
    addItems.mockRejectedValueOnce({ response: { data: { order: 'This order is finished; start a new one.' } } })
      .mockResolvedValueOnce({ id: 'o3', order_number: 'ORD-3', total: 40 })
    wrap(<TakeOrderPanel tenantId="t1" branchId="b1" canTakePayment addTo={{ orderId: 'o3', orderNumber: 'ORD-3', table: '7' }} />)
    expect(await screen.findByText('Adding to order ORD-3 · table 7')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Dine in' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Add Tea' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add to order' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This order is finished')
    await userEvent.click(screen.getByRole('button', { name: 'Add to order' }))
    expect(await screen.findByText('Items added to order \u2066ORD-3\u2069')).toBeInTheDocument()
    expect(addItems).toHaveBeenLastCalledWith('o3', [{ menu_item_id: 'tea', quantity: 1, extras: [], notes: '' }])
  })
})

describe('takeOrder strings', () => {
  it('has the same keys in fa, en and ar', () => {
    const base = Object.keys(en.takeOrder).sort()
    expect(Object.keys(fa.takeOrder).sort()).toEqual(base)
    expect(Object.keys(ar.takeOrder).sort()).toEqual(base)
  })
})
