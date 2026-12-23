/** Payments and refunds on the console order page, and once-only submissions. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import en from '@/i18n/locales/en.json'
import type { Order } from '@/types'

const addPayments = vi.fn()
const previewRefund = vi.fn()
const refund = vi.fn()
vi.mock('@/services/staff-order.service', () => ({
  staffOrderService: {
    addPayments: (...a: unknown[]) => addPayments(...a),
    previewRefund: (...a: unknown[]) => previewRefund(...a),
    refund: (...a: unknown[]) => refund(...a),
  },
}))

import { OrderMoneySection } from '@/components/admin/orders/OrderMoneySection'
import { forgetIdempotencyKey, idempotencyKeyFor } from '@/lib/idempotency'
import { normalizeOrderItem } from '@/lib/order-normalizers'

const order = (over: Partial<Order>): Order => ({
  id: 'o1', order_number: 'ORD-1', status: 'accepted', payment_method: 'cash', payment_status: 'pending', currency: 'IRT',
  total: 200, paid_amount: 0, refunded_amount: 0, due_amount: 200, refund_due_amount: 0, payments: [], refunds: [],
  items: [{ id: 'a', line_id: 7, name: 'Kebab', quantity: 2, unit_price: 100, total_price: 200, refunded_quantity: 0 }],
  ...over,
} as unknown as Order)

const PAID = order({
  payment_status: 'paid', paid_amount: 200, due_amount: 0,
  payments: [{ id: 'p1', method: 'cash', amount: '200', refunded_amount: '0', paid_at: '2026-12-24T08:00:00Z', estimated: true, reference: '', recorded_by_name: 'Ali R.' }],
} as unknown as Partial<Order>)

function show(o: Order, rights = { canTakePayment: true, canRefund: true }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={en}><OrderMoneySection order={o} {...rights} /></NextIntlClientProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  addPayments.mockReset().mockResolvedValue({})
  refund.mockReset().mockResolvedValue({})
  previewRefund.mockReset().mockResolvedValue(100)
})

describe('OrderMoneySection', () => {
  it('takes part in cash and part by card, never more than what is due', async () => {
    show(order({}))
    await userEvent.click(screen.getByRole('button', { name: 'Take payment' }))
    const cash = screen.getByLabelText('Cash')
    const save = screen.getByRole('button', { name: 'Save payment' })
    await userEvent.type(screen.getByLabelText('Card terminal'), '150')
    expect(save).toBeDisabled() // 200 + 150
    await userEvent.clear(cash)
    await userEvent.type(cash, '50')
    await userEvent.click(save)
    await waitFor(() => expect(addPayments).toHaveBeenCalledWith('o1', [{ method: 'cash', amount: '50' }, { method: 'card', amount: '150' }]))
  })

  it('refunds one dish with a reason, showing the amount the server works out', async () => {
    show(PAID)
    expect(screen.getByText('Estimated time')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Refund' }))
    expect(screen.getByTestId('refund-how')).toHaveTextContent('moves no money')
    await userEvent.click(screen.getByLabelText('Some items'))
    const quantity = screen.getByLabelText('Quantity of Kebab')
    await userEvent.clear(quantity)
    await userEvent.type(quantity, '1')
    await waitFor(() => expect(screen.getByTestId('refund-total')).toHaveTextContent('100'))
    const confirm = screen.getByRole('button', { name: 'Save refund record' })
    expect(confirm).toBeDisabled() // no reason yet
    await userEvent.selectOptions(screen.getByLabelText('Reason'), 'quality')
    await waitFor(() => expect(confirm).toBeEnabled())
    await userEvent.click(confirm)
    await waitFor(() => expect(refund).toHaveBeenCalledWith('o1', { reason: 'quality', items: [{ item_id: 7, quantity: 1 }] }))
  })

  it('never shows a cash or card refund as money that went back; a wallet refund does', () => {
    const refunded = (method: string, moved: boolean) => ({
      payment_method: method, payment_status: 'refunded', paid_amount: 200, refunded_amount: 200, due_amount: 0,
      refunds: [{ id: 'r', amount: '200', reason: 'quality', note: '', refunded_at: '2026-12-24T08:00:00Z', estimated: false, refunded_by_name: null, lines: [], parts: [{ method, amount: '200', moved }] }],
    } as unknown as Partial<Order>)
    const card = show(order(refunded('card', false)))
    expect(screen.getByText('Refund recorded')).toBeInTheDocument()
    expect(screen.getByText(/recorded only/)).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('not connected to the card terminal')
    expect(screen.queryByText(/wallet/i)).toBeNull()
    card.unmount()
    show(order(refunded('wallet', true)))
    expect(screen.getByText('Back in the wallet')).toBeInTheDocument()
    expect(screen.getByText(/returned to the customer/)).toBeInTheDocument()
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('warns about money kept from a cancelled order and hides what the user may not do', () => {
    show(order({ status: 'cancelled', payment_status: 'paid', paid_amount: 200, due_amount: 0, refund_due_amount: 200 }), { canTakePayment: true, canRefund: false })
    expect(screen.getByRole('status')).toHaveTextContent('has to go back to the customer')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows nothing for a server that does not record payments yet', () => {
    show(order({ paid_amount: undefined }))
    expect(screen.queryByTestId('order-money')).toBeNull()
  })
})

describe('idempotency keys', () => {
  it('same content keeps its key; other content, success or time gives a new one', () => {
    const key = idempotencyKeyFor('order', { a: 1 }, 1000)
    expect(idempotencyKeyFor('order', { a: 1 }, 2000)).toBe(key)
    expect(idempotencyKeyFor('other', { a: 1 }, 2000)).not.toBe(key)
    expect(idempotencyKeyFor('order', { a: 1 }, 1000 + 16 * 60 * 1000)).not.toBe(key)
    const next = idempotencyKeyFor('order', { a: 2 }, 3000)
    expect(next).not.toBe(key)
    forgetIdempotencyKey('order')
    expect(idempotencyKeyFor('order', { a: 2 }, 3000)).not.toBe(next)
  })
})

it('keeps the line number and refunded quantity of an order item', () => {
  const item = normalizeOrderItem({ line_id: 7, menu_item_id: 'm1', name: 'Kebab', quantity: 2, unit_price: '100', total_price: '200', refunded_quantity: 1, extras: [] })
  expect(item).toMatchObject({ line_id: 7, refunded_quantity: 1 })
})
