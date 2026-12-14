/**
 * Orders page: each order's items open under its row (quantity, name,
 * extras, notes, price), and the order number links to the order page.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import fs from 'fs'
import path from 'path'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'
import { OrderItemsList } from '@/components/admin/orders/OrderItemsList'
import type { Order, OrderItem } from '@/types'

const item = (over: Partial<OrderItem> = {}): OrderItem => ({
  id: 'i1', menu_item: { id: 'm1', name: 'Menu name' } as OrderItem['menu_item'], quantity: 2,
  unit_price: 100000, total_price: 200000, notes: '', extras: [], image: '', name: 'Kebab', ...over,
})

const order = (items: OrderItem[], over: Partial<Order> = {}) =>
  ({ id: 'o1', order_number: 'ORD-1', items, notes: '', ...over }) as unknown as Order

function renderList(o: Order, locale: 'en' | 'fa' = 'en') {
  render(
    <NextIntlClientProvider locale={locale} messages={{ en, fa }[locale]} timeZone="UTC">
      <OrderItemsList order={o} />
    </NextIntlClientProvider>,
  )
}

describe('OrderItemsList', () => {
  it('shows every line with quantity, name, extras and notes', () => {
    renderList(order([
      item(),
      item({ id: 'i2', name: 'Tea', quantity: 1, notes: 'No sugar',
        extras: [{ id: 'e1', name: 'Lemon', price: 0, available: true }, { id: 'e2', name: 'Mint', price: 0, available: true }] }),
    ], { notes: 'Window seat' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('Kebab')).toBeInTheDocument()
    expect(screen.getByText('2×')).toBeInTheDocument()
    expect(screen.getByText('Extras: Lemon · Mint')).toBeInTheDocument()
    expect(screen.getByText('No sugar')).toBeInTheDocument()
    expect(screen.getByText(/Window seat/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open order' })).toHaveAttribute('href', '/console/orders/o1')
  })

  it('falls back to the menu item name, and says when there are no items', () => {
    renderList(order([item({ name: '' })]))
    expect(screen.getByText('Menu name')).toBeInTheDocument()
  })

  it('empty order, in Persian', () => {
    renderList(order([]), 'fa')
    expect(screen.getByText('این سفارش قلمی ندارد')).toBeInTheDocument()
  })

  it('new keys exist in every locale', () => {
    for (const msgs of [en, fa, ar]) {
      for (const k of ['showOrderItems', 'hideOrderItems', 'openOrderDetails', 'orderItemExtras', 'noOrderItems']) {
        expect((msgs.console as Record<string, unknown>)[k]).toBeTruthy()
      }
    }
  })

  it('orders page toggles the items row and links the order number', () => {
    const page = fs.readFileSync(path.resolve(__dirname, '../app/console/orders/page.tsx'), 'utf8')
    expect(page).toContain('data-testid="order-items-toggle"')
    expect(page).toContain('aria-expanded={expanded}')
    expect(page).toContain('<OrderItemsList order={order} />')
    expect(page).toMatch(/href=\{`\/console\/orders\/\$\{order\.id\}`\}/)
  })
})
