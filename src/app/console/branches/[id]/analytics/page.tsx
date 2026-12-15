'use client'

import { use, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useAdminBranch, useBranchAnalytics, useBranchAccess } from '@/hooks'
import { useMoney } from '@/hooks/use-money'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { AnalyticsPeriodPicker } from '@/components/admin/AnalyticsPeriodPicker'
import type { AnalyticsMonths } from '@/lib/analytics-period'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import Link from 'next/link'

function MetricCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-xs text-[var(--fg-muted)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  )
}

/** Statuses of an order that reached the customer. */
const FINISHED = ['served', 'delivered', 'completed', 'picked_up']

function BranchAnalyticsContent({ id }: { id: string }) {
  const money = useMoney()
  const t = useTranslations('console')
  const [months, setMonths] = useState<AnalyticsMonths>(1)
  const period = t(`analyticsPeriods.m${months}`)
  const { data: branch, isLoading: branchLoading } = useAdminBranch(id)
  const { data: analytics, isLoading: analyticsLoading } = useBranchAnalytics(id, months)

  if (branchLoading) return <p className="p-6 text-[var(--fg-muted)]">{t('loadingAnalyticsEllipsis')}</p>
  if (!branch) return <p className="p-6 text-[var(--danger-text)]">{t('branchNotFoundPeriod')}</p>

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t('nameEmdashAnalytics', { name: branch.name })}</h1>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">{branch.location.city}</p>
        </div>
        <Link
          href={`/console/branches/${id}`}
          className="text-sm text-[var(--info-text)] hover:underline"
        >
          {t('backArrowToBranch')}
        </Link>
      </div>

      <AnalyticsPeriodPicker value={months} onChange={setMonths} />

      {analyticsLoading && <p className="text-[var(--fg-muted)]">{t('loadingAnalyticsEllipsis')}</p>}

      {analytics && (
        <>
          {/* Revenue */}
          <section className="rounded-lg border p-4">
            <h2 className="mb-3 font-semibold">{t('revenuePeriodLabel', { period })}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricCard label={t('totalRevenue')} value={money.formatIn(analytics.revenue.totalRevenue, analytics.currency)} />
              <MetricCard label={t('totalOrders')} value={analytics.revenue.totalOrders} />
              <MetricCard label={t('avgOrderValue')} value={money.formatIn(analytics.revenue.averageOrderValue, analytics.currency)} />
              <MetricCard label={t('revenueChangeLabel')} value={`${analytics.revenue.revenueChangePct > 0 ? '+' : ''}${analytics.revenue.revenueChangePct}%`} />
            </div>
          </section>

          {/* Orders */}
          <section className="rounded-lg border p-4">
            <h2 className="mb-3 font-semibold">{t('breadcrumbs.orders')} ({period})</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <MetricCard label={t('totalOrders')} value={analytics.orders.totalOrders} />
              <MetricCard label={t('statusCompleted')} value={FINISHED.reduce((n, s) => n + (analytics.orders.ordersByStatus[s] ?? 0), 0)} />
              <MetricCard label={t('statusCancelled')} value={analytics.orders.ordersByStatus.cancelled ?? 0} />
              <MetricCard label={t('statusPending')} value={analytics.orders.ordersByStatus.pending ?? 0} />
              <MetricCard label={t('preparingLabel')} value={analytics.orders.ordersByStatus.preparing ?? 0} />
              <MetricCard label={t('avgOrderValue')} value={money.formatIn(analytics.orders.averageOrderValue, analytics.currency)} />
            </div>
          </section>

          {/* Reservations */}
          <section className="rounded-lg border p-4">
            <h2 className="mb-3 font-semibold">{t('breadcrumbs.reservations')} ({period})</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricCard label={t('totalLabel')} value={analytics.reservations.totalReservations} />
              <MetricCard label={t('statusUpcoming')} value={analytics.reservations.upcomingReservations} />
              <MetricCard label={t('statusCancelled')} value={analytics.reservations.cancelledReservations} />
              <MetricCard label={t('occupancyRate')} value={`${(analytics.reservations.occupancyRate * 100).toFixed(0)}%`} />
            </div>
          </section>
        </>
      )}

      {!analytics && !analyticsLoading && (
        <p className="text-[var(--fg-muted)]">{t('noAnalyticsAvailableForBranch')}</p>
      )}
    </div>
  )
}

export default function BranchAnalyticsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  // Phase 9.4 — defense-in-depth only (see useBranchAccess()'s doc
  // comment): this branch id comes straight from the URL, so a direct
  // navigation to a branch outside the session's branchAccess must not
  // reach BranchAnalyticsContent (and therefore must not fire
  // useAdminBranch()/useBranchAnalytics()) at all. The backend remains
  // the actual enforcement point for these endpoints.
  const hasBranchAccess = useBranchAccess(id)
  return (
    <ErrorBoundary feature="Branch Analytics">
      <PermissionGuard permission="branches.view"fallback={<AccessDenied />}>
        {hasBranchAccess ? <BranchAnalyticsContent id={id} /> : <AccessDenied />}
      </PermissionGuard>
    </ErrorBoundary>
  )
}
