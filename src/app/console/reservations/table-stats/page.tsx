'use client'

/**
 * How a branch's tables were used over the last 7, 30 or 90 days: the plan
 * shaded by occupancy, the headline numbers, arrivals by hour and every
 * table's numbers.
 */
import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { useFormatter, useTranslations } from 'next-intl'
import { ArrowLeft, LayoutGrid } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { selectClass } from '@/components/superadmin/shared'
import { HeatScale, HourBars, StatsFloor, StatsTable } from '@/components/floor-plan/TableStats'
import { useAdminBranches, useConsoleBranchId, useConsoleTenantId } from '@/hooks'
import { useConsoleFloorPlan } from '@/hooks/floor-plans'
import { useTableStats } from '@/hooks/floor-live'
import { STAT_RANGES, type StatRange } from '@/services/table-stats.service'
import type { PlanFixture } from '@/types/floor-plan'

function Tile({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
      <dt className="text-xs text-[var(--fg-muted)]">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums text-[var(--fg)]" data-testid={testId}>{value}</dd>
    </div>
  )
}

function Content() {
  const t = useTranslations('console.tableStats')
  const tPlan = useTranslations('console.floorPlan')
  const format = useFormatter()
  const tenantId = useConsoleTenantId() ?? ''
  const currentBranch = useConsoleBranchId()
  const { data: branches = [] } = useAdminBranches(tenantId)
  const [picked, setPicked] = useState('')
  const [onlyBranch] = branches.length === 1 ? branches : []
  const branchId = picked || currentBranch || onlyBranch?.id || ''
  const [days, setDays] = useState<StatRange>(30)
  const plan = useConsoleFloorPlan(branchId || undefined)
  const stats = useTableStats(branchId || undefined, days)
  const [floorId, setFloorId] = useState('')

  const floors = useMemo(() => (plan.data?.floors ?? []).filter((f) => f.tables.length > 0), [plan.data])
  const floor = floors.find((f) => f.id === floorId) ?? floors[0]
  const rows = useMemo(() => new Map((stats.data?.tables ?? []).map((r) => [r.id, r])), [stats.data])
  const fixtureLabel = useCallback((f: PlanFixture) => f.label || tPlan(`fixtures.${f.kind}`), [tPlan])
  const pct = (v: number) => format.number(v, { style: 'percent', maximumFractionDigits: 0 })
  const totals = stats.data?.totals

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6">
      <Link href="/console/reservations" className="inline-flex items-center gap-1 min-h-[24px] py-0.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t('back')}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--fg)]">{t('title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--fg-muted)]">{t('subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {branches.length > 1 && (
            <label className="flex min-w-[220px] flex-col gap-1.5 text-sm">
              <span className="font-medium text-[var(--fg)]">{t('branch')}</span>
              <select className={selectClass} value={branchId} onChange={(e) => { setPicked(e.target.value); setFloorId('') }}>
                {!branchId && <option value="" disabled>{t('pickBranch')}</option>}
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          )}
          <div role="group" aria-label={t('range')} className="flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1">
            {STAT_RANGES.map((n) => (
              <Button key={n} size="sm" variant={days === n ? 'default' : 'ghost'} aria-pressed={days === n} onClick={() => setDays(n)}>
                {t('lastDays', { count: n })}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {!branchId ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('pickBranch')}</p>
      ) : plan.isError || stats.isError ? (
        <div className="flex items-center gap-3">
          <p className="text-sm text-[var(--fg-muted)]">{t('loadFailed')}</p>
          <Button size="sm" variant="secondary" onClick={() => { plan.refetch(); stats.refetch() }}>{t('retry')}</Button>
        </div>
      ) : !plan.data || !stats.data || !totals ? (
        <Skeleton className="h-[60vh] w-full" />
      ) : !floor ? (
        <EmptyState
          icon={<LayoutGrid className="h-8 w-8" aria-hidden="true" />}
          title={t('noPlan')}
          description={t('noPlanHint')}
          action={<Link href="/console/reservations/floor-plan"><Button size="sm">{t('openEditor')}</Button></Link>}
        />
      ) : (
        <>
          <p className="text-sm text-[var(--fg-muted)]" data-testid="stats-range">
            {t('rangeNote', {
              from: format.dateTime(new Date(`${stats.data.from}T12:00:00`), { dateStyle: 'medium' }),
              to: format.dateTime(new Date(`${stats.data.to}T12:00:00`), { dateStyle: 'medium' }),
              days: stats.data.open_days,
            })}
          </p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <Tile label={t('tiles.occupancy')} value={pct(totals.occupancy)} testId="stats-occupancy" />
            <Tile label={t('tiles.visits')} value={format.number(totals.visits)} testId="stats-visits" />
            <Tile label={t('tiles.guests')} value={format.number(totals.guests)} testId="stats-guests" />
            <Tile label={t('tiles.averageParty')} value={format.number(totals.average_party, { maximumFractionDigits: 1 })} testId="stats-party" />
            <Tile label={t('tiles.walkIns')} value={format.number(totals.walk_ins)} testId="stats-walk-ins" />
            <Tile label={t('tiles.noShows')} value={format.number(totals.no_shows)} testId="stats-no-shows" />
          </dl>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section aria-labelledby="stats-plan" className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="stats-plan" className="font-semibold text-[var(--fg)]">{t('planTitle')}</h2>
                <HeatScale />
              </div>
              {floors.length > 1 && (
                <div role="tablist" aria-label={t('floors')} className="flex flex-wrap gap-1.5">
                  {floors.map((f) => (
                    <button
                      key={f.id} type="button" role="tab" aria-selected={f.id === floor.id} onClick={() => setFloorId(f.id)}
                      className={`min-h-[32px] rounded-lg px-3 text-sm ${f.id === floor.id
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border border-[var(--border)] text-[var(--fg)] hover:bg-[var(--surface-sunken)]'}`}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              )}
              <StatsFloor floor={floor} rows={rows} fixtureLabel={fixtureLabel} />
            </section>
            <section aria-labelledby="stats-hours" className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
              <h2 id="stats-hours" className="font-semibold text-[var(--fg)]">{t('hoursTitle')}</h2>
              <p className="text-xs text-[var(--fg-muted)]">{t('hoursHint')}</p>
              <HourBars hours={stats.data.hours} />
            </section>
          </div>

          <section aria-labelledby="stats-tables" className="space-y-3">
            <h2 id="stats-tables" className="font-semibold text-[var(--fg)]">{t('tablesTitle')}</h2>
            <StatsTable rows={stats.data.tables} />
            <p className="text-xs text-[var(--fg-muted)]">{t('footnote')}</p>
          </section>
        </>
      )}
    </div>
  )
}

export default function TableStatsPage() {
  return (
    <PermissionGuard permission="reservations.view" fallback={<AccessDenied />}>
      <ErrorBoundary feature="TableStats">
        <Content />
      </ErrorBoundary>
    </PermissionGuard>
  )
}
