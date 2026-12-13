'use client'

/**
 * The live floor: a branch's floor plan with every table coloured by what is
 * happening there now. Staff pick a table to seat, finish or move its guests,
 * or seat walk-ins. Updates on reservation and order events and each minute.
 * The timeline view lays out a whole day table by table instead.
 */
import { useCallback, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import { ArrowLeft, ChevronLeft, ChevronRight, GanttChart, LayoutGrid, Map as MapIcon, MousePointerClick, RefreshCw } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { DateField } from '@/components/ui/DateField'
import { EmptyState } from '@/components/ui/EmptyState'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { TablePickerModal } from '@/components/admin/ReservationTables'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { selectClass } from '@/components/superadmin/shared'
import { LiveFloorCanvas, STATE_TONE } from '@/components/floor-plan/LiveFloorCanvas'
import { guestName, LiveTablePanel, ReservationCard } from '@/components/floor-plan/LiveTablePanel'
import { shiftDay, TableTimeline } from '@/components/floor-plan/TableTimeline'
import { WaitlistPanel } from '@/components/floor-plan/WaitlistPanel'
import { useAdminBranches, useConsoleBranchId, useConsoleTenantId, usePermission } from '@/hooks'
import { useConsoleFloorPlan } from '@/hooks/floor-plans'
import { useFloorLive, useFloorTimeline } from '@/hooks/floor-live'
import { asReservation, LIVE_STATES, type LiveReservation, type LiveTable } from '@/services/floor-live.service'
import type { PlanFixture, PlanTable } from '@/types/floor-plan'

type View = 'floor' | 'timeline'

function Waiting({ rows, branchId, title }: { rows: LiveReservation[]; branchId: string; title?: string }) {
  const t = useTranslations('console.floorLive')
  const dt = useDateTime()
  const canManage = usePermission('reservations.manage')
  const [placing, setPlacing] = useState<LiveReservation | null>(null)
  if (!rows.length) return null
  return (
    <section aria-labelledby="live-waiting" className="space-y-2" data-testid="live-unplaced">
      <h2 id="live-waiting" className="text-sm font-semibold text-[var(--fg)]">{title ?? t('unplaced')}</h2>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm">
            <span className="font-medium text-[var(--fg)]">{guestName(r, t('walkIn'))}</span>
            <span className="text-[var(--fg-muted)]">
              <span dir="ltr">{dt.clock(r.time)}</span> · {t('guestCount', { count: r.party_size })}
            </span>
            {r.status === 'seated' && <span className="text-xs text-[var(--fg-muted)]">{t('states.seated')}</span>}
            {r.late && <span className="text-xs font-medium text-[var(--danger-text)]">{t('late')}</span>}
            {canManage && (
              <Button size="sm" variant="secondary" className="ms-auto" onClick={() => setPlacing(r)}>{t('chooseTable')}</Button>
            )}
          </li>
        ))}
      </ul>
      {placing && <TablePickerModal reservation={asReservation(placing, branchId)} onClose={() => setPlacing(null)} />}
    </section>
  )
}

function Content() {
  const t = useTranslations('console.floorLive')
  const dt = useDateTime()
  const tPlan = useTranslations('console.floorPlan')
  const tenantId = useConsoleTenantId() ?? ''
  const canManage = usePermission('reservations.manage')
  const currentBranch = useConsoleBranchId()
  const { data: branches = [] } = useAdminBranches(tenantId)
  const [picked, setPicked] = useState('')
  const [onlyBranch] = branches.length === 1 ? branches : []
  const branchId = picked || currentBranch || onlyBranch?.id || ''
  const plan = useConsoleFloorPlan(branchId || undefined)
  const live = useFloorLive(branchId || undefined)
  const [floorId, setFloorId] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [view, setView] = useState<View>('floor')
  const [day, setDay] = useState<string | undefined>(undefined)
  const [bookingId, setBookingId] = useState<string | null>(null)
  const timeline = useFloorTimeline(view === 'timeline' && branchId ? branchId : undefined, day)
  const booking = useMemo(() => {
    if (!bookingId || !timeline.data) return null
    return [...timeline.data.tables.flatMap((row) => row.bookings), ...timeline.data.unplaced]
      .find((b) => b.id === bookingId) ?? null
  }, [bookingId, timeline.data])
  const shownDay = day ?? timeline.data?.date ?? ''
  const pickDay = (next: string | undefined) => {
    setDay(next)
    setBookingId(null)
  }

  const floors = useMemo(() => (plan.data?.floors ?? []).filter((f) => f.tables.length > 0), [plan.data])
  const floor = floors.find((f) => f.id === floorId) ?? floors[0]
  const byTable = useMemo(() => new Map((live.data?.tables ?? []).map((row) => [row.id, row])), [live.data])
  const selected = floor?.tables.find((tb) => tb.id === selectedId) ?? null
  const counts = useMemo(() => {
    const out = { free: 0, reserved: 0, due: 0, seated: 0 }
    for (const tb of floors.flatMap((f) => f.tables)) out[byTable.get(tb.id)?.state ?? 'free'] += 1
    return out
  }, [floors, byTable])

  const fixtureLabel = useCallback((f: PlanFixture) => f.label || tPlan(`fixtures.${f.kind}`), [tPlan])
  const tableLabel = useCallback((tb: PlanTable, row: LiveTable | undefined) => {
    const state = row?.state ?? 'free'
    const label = row?.reservation?.late && state === 'due' ? t('states.late') : t(`states.${state}`)
    const who = row?.reservation
      ? `, ${guestName(row.reservation, t('walkIn'))}, ${dt.clock(row.reservation.time)}, ${t('guestCount', { count: row.reservation.party_size })}`
      : ''
    return `${t('tableAria', { code: tb.code, seats: tb.seats })}: ${label}${who}`
  }, [t, dt])

  const pickBranch = (id: string) => {
    setPicked(id)
    setFloorId('')
    setSelectedId(null)
    setBookingId(null)
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-6">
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
              <select className={selectClass} value={branchId} onChange={(e) => pickBranch(e.target.value)}>
                {!branchId && <option value="" disabled>{t('pickBranch')}</option>}
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          )}
          {live.data && view === 'floor' && (
            <Button
              size="sm" variant="secondary" onClick={() => live.refetch()} loading={live.isFetching}
              aria-label={t('refresh')} data-testid="live-refresh"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span dir="ltr">{dt.clock(live.data.time)}</span>
            </Button>
          )}
        </div>
      </div>

      {!branchId ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('pickBranch')}</p>
      ) : plan.isError || live.isError ? (
        <div className="flex items-center gap-3">
          <p className="text-sm text-[var(--fg-muted)]">{t('loadFailed')}</p>
          <Button size="sm" variant="secondary" onClick={() => { plan.refetch(); live.refetch() }}>{t('retry')}</Button>
        </div>
      ) : !plan.data || !live.data ? (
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
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div role="group" aria-label={t('view')} className="inline-flex rounded-lg border border-[var(--border)] p-0.5">
              {([['floor', MapIcon], ['timeline', GanttChart]] as const).map(([v, Icon]) => (
                <button
                  key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
                  data-testid={`live-view-${v}`}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-sm ${view === v
                    ? 'bg-[var(--accent-subtle)] font-medium text-[var(--accent-text)]'
                    : 'text-[var(--fg-secondary)] hover:bg-[var(--surface-sunken)]'}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {t(`views.${v}`)}
                </button>
              ))}
            </div>
            {view === 'timeline' && shownDay && (
              <div className="flex flex-wrap items-end gap-1.5" data-testid="timeline-day">
                <Button size="sm" variant="secondary" aria-label={t('timeline.previousDay')} onClick={() => pickDay(shiftDay(shownDay, -1))}>
                  <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                </Button>
                <DateField
                  value={shownDay} onChange={(v) => v && pickDay(v)} aria-label={t('timeline.day')}
                  className="w-[220px]"
                />
                <Button size="sm" variant="secondary" aria-label={t('timeline.nextDay')} onClick={() => pickDay(shiftDay(shownDay, 1))}>
                  <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                </Button>
                {day && (
                  <Button size="sm" variant="ghost" onClick={() => pickDay(undefined)}>{t('timeline.today')}</Button>
                )}
              </div>
            )}
          </div>

          {view === 'timeline' ? (
            timeline.isError ? (
              <div className="flex items-center gap-3">
                <p className="text-sm text-[var(--fg-muted)]">{t('timeline.loadFailed')}</p>
                <Button size="sm" variant="secondary" onClick={() => timeline.refetch()}>{t('retry')}</Button>
              </div>
            ) : !timeline.data ? (
              <Skeleton className="h-[50vh] w-full" />
            ) : (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
                <div className="min-w-0">
                  <TableTimeline
                    timeline={timeline.data} floors={floors} selectedId={bookingId}
                    onSelect={(b) => setBookingId(b.id)}
                  />
                </div>
                <aside className="space-y-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
                  {booking ? (
                    <ReservationCard r={booking} branchId={branchId} canManage={canManage} />
                  ) : (
                    <p className="flex items-center gap-2 text-sm text-[var(--fg-muted)]">
                      <MousePointerClick className="h-4 w-4" aria-hidden="true" />
                      {t('timeline.pickBooking')}
                    </p>
                  )}
                  <Waiting rows={timeline.data.unplaced} branchId={branchId} title={t('timeline.unplaced')} />
                </aside>
              </div>
            )
          ) : (
          <>
          <ul className="flex flex-wrap gap-2" aria-label={t('legend')} data-testid="live-legend">
            {LIVE_STATES.map((s) => (
              <li key={s} className="flex items-center gap-2 rounded-full border border-[var(--border)] px-3 py-1 text-sm text-[var(--fg)]">
                <span aria-hidden="true" className="h-3 w-3 rounded-full border-2" style={{ background: STATE_TONE[s].fill, borderColor: STATE_TONE[s].stroke }} />
                {t(`states.${s}`)}
                <span className="font-semibold" data-testid={`live-count-${s}`}>{counts[s]}</span>
              </li>
            ))}
          </ul>

          {floors.length > 1 && (
            <div role="tablist" aria-label={t('floors')} className="flex flex-wrap gap-1.5">
              {floors.map((f) => (
                <button
                  key={f.id} type="button" role="tab" aria-selected={f.id === floor.id}
                  onClick={() => { setFloorId(f.id); setSelectedId(null) }}
                  className={`min-h-[36px] rounded-lg px-3 text-sm ${f.id === floor.id
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border border-[var(--border)] text-[var(--fg)] hover:bg-[var(--surface-sunken)]'}`}
                >
                  {f.name}
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0 overflow-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-2">
              <LiveFloorCanvas
                floor={floor} live={byTable} selectedId={selectedId} onSelect={setSelectedId}
                fixtureLabel={fixtureLabel} tableLabel={tableLabel}
              />
            </div>
            <aside className="space-y-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
              {selected ? (
                <LiveTablePanel
                  table={selected} live={byTable.get(selected.id)} floor={live.data} branchId={branchId}
                  areaName={floor.areas.find((a) => a.id === selected.area_id)?.name ?? ''}
                />
              ) : (
                <p className="flex items-center gap-2 text-sm text-[var(--fg-muted)]">
                  <MousePointerClick className="h-4 w-4" aria-hidden="true" />
                  {t('pickTable')}
                </p>
              )}
              <Waiting rows={live.data.unplaced} branchId={branchId} />
              <WaitlistPanel branchId={branchId} />
            </aside>
          </div>
          </>
          )}
        </>
      )}
    </div>
  )
}

export default function LiveFloorPage() {
  return (
    <PermissionGuard permission="reservations.view" fallback={<AccessDenied />}>
      <ErrorBoundary feature="LiveFloor">
        <Content />
      </ErrorBoundary>
    </PermissionGuard>
  )
}
