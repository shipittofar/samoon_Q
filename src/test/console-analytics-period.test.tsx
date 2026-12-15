/**
 * The analytics pages offer monthly / 3 / 6 / 9 / 12 months, in the chosen
 * language, and ask the backend for the period that was picked.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import fa from '@/i18n/locales/fa.json'
import { analyticsPeriodParams } from '@/lib/analytics-period'

vi.mock('@/hooks/use-money', () => ({ useMoney: () => ({ formatIn: (v: number) => String(v) }) }))
vi.mock('@/components/auth/PermissionGuard', () => ({ PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }))

const { useBranchAnalytics } = vi.hoisted(() => ({ useBranchAnalytics: vi.fn() }))
vi.mock('@/hooks', () => ({
  useAdminBranch: () => ({ data: { id: 'b1', name: 'مرکزی', location: { city: 'تهران' } }, isLoading: false }),
  useBranchAccess: () => true,
  useBranchAnalytics,
}))

import BranchAnalyticsPage from '@/app/console/branches/[id]/analytics/page'

const analytics = {
  currency: 'IRT',
  revenue: { branchId: 'b1', totalRevenue: 10, revenueChangePct: 0, averageOrderValue: 5, totalOrders: 2, period: 'month' },
  orders: { branchId: 'b1', totalOrders: 2, ordersByStatus: {}, averageOrderValue: 5, period: 'month' },
  reservations: { branchId: 'b1', totalReservations: 1, upcomingReservations: 0, cancelledReservations: 0, occupancyRate: 0, period: 'month' },
}

async function open() {
  await act(async () => {
    render(
      <NextIntlClientProvider locale="fa" messages={fa}>
        <React.Suspense><BranchAnalyticsPage params={Promise.resolve({ id: 'b1' })} /></React.Suspense>
      </NextIntlClientProvider>,
    )
  })
}

describe('analytics period', () => {
  beforeEach(() => {
    useBranchAnalytics.mockReset()
    useBranchAnalytics.mockReturnValue({ data: analytics, isLoading: false })
  })

  it('shows the period in Persian, never the raw "month"', async () => {
    await open()
    expect(screen.getByRole('heading', { name: 'درآمد (ماهانه)' })).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('month')
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['ماهانه', '۳ ماهه', '۶ ماهه', '۹ ماهه', '۱۲ ماهه'])
  })

  it('asks for the picked period and keeps the buttons while it loads', async () => {
    await open()
    useBranchAnalytics.mockReturnValue({ data: undefined, isLoading: true })
    fireEvent.click(screen.getByRole('button', { name: '۶ ماهه' }))
    expect(useBranchAnalytics).toHaveBeenLastCalledWith('b1', 6)
    expect(screen.getByRole('button', { name: '۶ ماهه' })).toHaveAttribute('aria-pressed', 'true')
    useBranchAnalytics.mockReturnValue({ data: analytics, isLoading: false })
    fireEvent.click(screen.getByRole('button', { name: '۱۲ ماهه' }))
    expect(screen.getByRole('heading', { name: 'درآمد (۱۲ ماهه)' })).toBeInTheDocument()
  })

  it('sends the start of the period; one month is the backend default', () => {
    expect(analyticsPeriodParams(1)).toEqual({})
    const days = (Date.now() - Date.parse(analyticsPeriodParams(9).dateFrom!)) / 86_400_000
    expect(Math.round(days)).toBe(270)
  })
})
