/**
 * The console analytics page shows the backend's numbers in the business's
 * currency, and leaves out the parked features (loyalty, promotions, vendors).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/console/analytics',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks/use-money', () => ({
  useMoney: () => ({ formatIn: (v: number, c?: string) => `${v.toLocaleString('en')} ${c ?? '?'}` }),
}))
vi.mock('@/components/auth/PermissionGuard', () => ({ PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('@/components/admin/RealtimeDashboardWidgets', () => ({ BranchContextIndicator: () => null }))

const { summary, notUsed } = vi.hoisted(() => ({
  notUsed: () => { throw new Error('parked section was rendered') },
  summary: {
  currency: 'IRT', periodDays: 30, totalRevenue: 2500000, revenueChangePct: 12.5, totalOrders: 40, ordersChangePct: 5,
  totalReservations: 7, reservationsChangePct: 0, newCustomers: 3, customersChangePct: 0,
  activeVendors: 0, loyaltyMembersActive: 0, activePromotions: 0,
  },
}))
vi.mock('@/hooks', () => ({
  useAnalyticsSummary: () => ({ data: summary, isLoading: false }),
  useAnalyticsComparison: () => ({ current: summary, previous: { ...summary, totalRevenue: 2000000 }, isLoading: false }),
  useRevenueAnalytics: () => ({ data: { currency: 'IRT', totalRevenue: 2500000, revenueChangePct: 12.5, averageOrderValue: 62500, totalOrders: 40, dailyRevenue: [], topItems: [] }, isLoading: false }),
  useReservationAnalytics: () => ({ data: { totalReservations: 7, reservationsChangePct: 0, upcomingReservations: 2, cancelledReservations: 1, completedReservations: 4, tablesTotal: 0, tablesOccupied: 0, occupancyRate: 0, dailyReservations: [] }, isLoading: false }),
  useMenuAnalytics: () => ({ data: { currency: 'IRT', topSellers: [], slowMovers: [], categoryPerformance: [], totalItemsSold: 90, totalMenuRevenue: 2400000 }, isLoading: false }),
  useLoyaltyAnalytics: notUsed,
  usePromotionAnalytics: notUsed,
  useVendorAnalytics: notUsed,
  useSelectedBranch: () => null,
  useBranchState: () => 'ready',
  useExportAnalytics: () => ({ mutate: vi.fn(), isPending: false }),
}))

import AdminAnalyticsPage from '@/app/console/analytics/page'

describe('console analytics page', () => {
  it('shows real numbers in Toman and leaves out parked sections', () => {
    render(<NextIntlClientProvider locale="en" messages={en}><AdminAnalyticsPage /></NextIntlClientProvider>)
    expect(screen.getAllByText('2,500,000 IRT').length).toBeGreaterThan(0)
    expect(screen.getByText('62,500 IRT')).toBeInTheDocument()
    expect(screen.getByText('2,000,000 IRT', { exact: false })).toBeInTheDocument()  // previous period
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument()
    const c = en.console as unknown as Record<string, string>
    for (const key of ['loyaltyLabel', 'promotionsLabel', 'vendorsLabel', 'activeVendorsLabel', 'activePromotions']) {
      expect(screen.queryByRole('heading', { name: c[key] })).not.toBeInTheDocument()
      expect(screen.queryByText(c[key])).not.toBeInTheDocument()
    }
    const exportOptions = Array.from(document.querySelectorAll('option')).map((o) => o.value)
    expect(exportOptions).not.toContain('loyalty')
    expect(exportOptions).toContain('menu')
  })
})
