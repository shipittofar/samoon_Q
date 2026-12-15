/**
 * The console customer page (live mode): one profile request plus the loyalty
 * account, never the CRM addresses the backend does not have, and no repeats
 * of a 404.
 */
import { readFileSync } from 'fs'
import { Suspense } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/i18n/locales/en.json'

const get = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_USE_MOCK = 'false'
  return vi.fn()
})
vi.mock('@/services/axios.instance', () => ({ default: { get }, api: { get } }))
vi.mock('@/components/auth/PermissionGuard', () => ({
  PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/hooks/console-workspace', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useConsoleTenantId: () => 't1',
}))

import CustomerDetailPage from '@/app/console/customers/[id]/page'

const PROFILE = {
  id: 'u1', first_name: 'Ada', last_name: 'L', email: null, phone_number: '09120000000', is_verified: true,
  orders_count: 3, reservations_count: 1, currency: 'IRT', total_spent: '30.00', avg_order_value: '15.00',
  favorite_item: 'Kebab', last_order_at: '2026-12-01T10:00:00Z', first_activity_at: '2026-11-01T10:00:00Z',
  last_activity_at: '2026-12-01T10:00:00Z',
  branches: [{ branch_id: 'b1', branch_name: 'Central', orders_count: 3, reservations_count: 1, last_activity_at: '2026-12-01T10:00:00Z' }],
}
const EMPTY = { count: 0, next: null, previous: null, results: [] }
const urls = () => get.mock.calls.map((c) => String(c[0]))

async function open() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } }) // the app sets a staleTime too
  const params = Promise.resolve({ id: 'u1' })
  await act(async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en as never} timeZone="UTC">
        <QueryClientProvider client={qc}>
          <Suspense><CustomerDetailPage params={params} /></Suspense>
        </QueryClientProvider>
      </NextIntlClientProvider>,
    )
  })
}

beforeEach(() => { get.mockReset() })
afterEach(cleanup)

describe('console customer page', () => {
  it('opens with one profile request and the loyalty account', async () => {
    get.mockImplementation(async (url: string) => ({ data: url.includes('/customers/u1/') ? PROFILE : EMPTY }))
    await open()
    expect(await screen.findByText('Ada L')).toBeTruthy()
    expect(screen.getByText('Central')).toBeTruthy()
    expect(urls().filter((u) => u === '/orders/console-orders/tenants/t1/customers/u1/')).toHaveLength(1)
    expect(urls()).toEqual([expect.stringContaining('/customers/u1/'), expect.stringContaining('loyalty')])
    expect(urls().some((u) => u.startsWith('/admin/'))).toBe(false)
    expect(screen.queryByText('Marketing')).toBeNull()
  })

  it('asks for the orders only when their tab opens, for this customer', async () => {
    get.mockImplementation(async (url: string) => ({ data: url.includes('/customers/u1/') ? PROFILE : EMPTY }))
    await open()
    await act(async () => { fireEvent.click(await screen.findByText('View Orders')) })
    expect(await screen.findByText('No orders found for this customer.')).toBeTruthy()
    expect(get).toHaveBeenLastCalledWith(
      '/orders/console-orders/tenants/t1/branches/',
      { params: { customer: 'u1', page: 1 } },
    )
  })

  it.each([[404, 'Customer not found.'], [500, 'Could not load this customer.']])('a %i says "%s"', async (status, text) => {
    get.mockRejectedValue({ response: { status } })
    await open()
    expect(await screen.findByText(text)).toBeTruthy()
  })

  it('the app never repeats a refused request', () => {
    expect(readFileSync('src/providers/index.tsx', 'utf8')).toMatch(/status >= 400 && status < 500 && status !== 408 && status !== 429\) return false/)
  })
})
