'use client'

/**
 * Day route page ("مسیر روز من"). The customer picks the places themself
 * (PlacePicker, or "Add to my day route" on a business page); the plan picks
 * the order and times. Each stop offers what that business has switched on
 * (order, menu, reservation, call) — see src/lib/planner/stop-actions.ts.
 * "Start route" switches to the on-the-move view (one stop at a time, timed
 * from where the customer is now); turn-by-turn directions are handed to a
 * navigation app and the route waits here for the way back.
 * Signed in and on the move, the server keeps a light copy of the route for
 * its alerts (time to go, order ready, running late); an alert opens this
 * page at its stop (?stop=) or at "move it" (?move=).
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import {
  ArrowDown, ArrowUp, Bookmark, CheckCircle2, Car, Bike, CalendarCheck, Footprints, CarTaxiFront, Clock, Flag, Hourglass,
  Navigation, Phone, Play, Plus, Route, Settings2, ShoppingBag, Sparkles, Trash2, AlertTriangle, UtensilsCrossed, X, type LucideIcon,
} from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Footer } from '@/components/layout/Footer'
import { LocationChip } from '@/components/location/LocationChip'
import { DirectionsButton } from '@/components/location/DirectionsButton'
import { MapViewLazy, type MapMarker } from '@/components/maps'
import { PlacePicker } from '@/components/plan/PlacePicker'
import { ReserveSheet, type SheetStop } from '@/components/plan/ReserveSheet'
import { OrderSheet } from '@/components/plan/OrderSheet'
import { OnTheMove } from '@/components/plan/OnTheMove'
import { HandoffSheet } from '@/components/plan/HandoffSheet'
import { MoveBookingSheet } from '@/components/plan/MoveBookingSheet'
import { DaySummary, type SummaryRow } from '@/components/plan/DaySummary'
import { RouteAlerts } from '@/components/plan/RouteAlerts'
import { useRouteAlertsSync } from '@/hooks/route-alerts'
import { planFromHere } from '@/lib/planner/live'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { useDiscover } from '@/hooks'
import { useUserLocation } from '@/hooks/location'
import { useDayPlanStore, type StopBooking } from '@/stores/day-plan-store'
import { useNavigationStore, type TravelModePreference } from '@/stores/navigation-store'
import { buildPlanTasks } from '@/lib/planner/candidates'
import { stopActions, type StopActionKind } from '@/lib/planner/stop-actions'
import { formatClock, parseClock, planDay, type DayPlan, type PlannedStop } from '@/lib/planner/plan'
import { localDay } from '@/lib/planner/stop-booking'
import type { HandoffStop } from '@/lib/planner/handoff'
import { TRAVEL_MODES, type TravelMode } from '@/lib/travel'
import { cn } from '@/utils'

const MODE_ICONS: Record<TravelMode, LucideIcon> = { drive: Car, taxi: CarTaxiFront, walk: Footprints, bike: Bike }
const ACTION_ICONS: Record<StopActionKind, LucideIcon> = { order: ShoppingBag, menu: UtensilsCrossed, reserve: CalendarCheck, call: Phone }

function nowMinutes(): number {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

const NO_STOPS: PlannedStop[] = []

type AlertLinkTarget = { kind: 'stop' | 'move'; taskId: string }

/** Reads ?stop= / ?move= from a route alert; in its own Suspense so the page stays server-rendered. */
function AlertLink({ onLink }: { onLink: (link: AlertLinkTarget) => void }) {
  const params = useSearchParams()
  const stop = params.get('stop')
  const move = params.get('move')
  useEffect(() => {
    if (move) onLink({ kind: 'move', taskId: move })
    else if (stop) onLink({ kind: 'stop', taskId: stop })
  }, [stop, move, onLink])
  return null
}

function nowRounded(): number {
  const d = new Date()
  return Math.ceil((d.getHours() * 60 + d.getMinutes()) / 5) * 5
}

export function PlanClientPage() {
  const t = useTranslations('planner')
  const dt = useDateTime()
  const tDir = useTranslations('directions')
  const { data: items = [], isLoading } = useDiscover()
  const { location } = useUserLocation()
  const store = useDayPlanStore()
  const { travelMode, setTravelMode } = useNavigationStore()

  // Start time / weekday live in the page (a plan is for today).
  const [startClock, setStartClock] = useState<string>('')
  useEffect(() => setStartClock(formatClock(nowRounded())), [])
  const startMin = parseClock(startClock) ?? 0
  const [weekday, setWeekday] = useState(0)
  useEffect(() => setWeekday(new Date().getDay()), [])

  const [adding, setAdding] = useState(false)
  const [sheet, setSheet] = useState<{ kind: 'reserve' | 'order'; stop: SheetStop; menuHref: string } | null>(null)
  const closeSheet = useCallback(() => setSheet(null), [])
  const [moveSheet, setMoveSheet] = useState<{ stop: SheetStop; booking: StopBooking } | null>(null)
  const closeMoveSheet = useCallback(() => setMoveSheet(null), [])
  const [handoffOpen, setHandoffOpen] = useState(false)
  const closeHandoff = useCallback(() => setHandoffOpen(false), [])
  // On the move, arrival times count from now; refreshed every half minute.
  const [nowMin, setNowMin] = useState(0)
  const [today, setToday] = useState('')
  useEffect(() => {
    const tick = () => {
      setNowMin(nowMinutes())
      setToday(localDay())
    }
    tick()
    if (!store.moving) return
    const id = window.setInterval(tick, 30_000)
    // Back from the navigation app: update at once.
    const onVisible = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [store.moving])
  const located = location.source !== 'default'
  const start = location.point

  const plannerItems = items
  const tasks = useMemo(() => buildPlanTasks(plannerItems, store.tasks, start), [plannerItems, store.tasks, start])
  const options = {
    start,
    startMin,
    weekday,
    travelMode,
    returnToStart: store.returnToStart,
  } as const
  const plan: DayPlan | null = useMemo(
    () => (tasks.length && startClock ? planDay(tasks, { ...options, optimizeOrder: store.optimizeOrder }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, startClock, startMin, weekday, travelMode, store.optimizeOrder, store.returnToStart, start],
  )
  // How much the optimized order saves over the customer's own order.
  const asListed = useMemo(
    () => (plan && store.optimizeOrder && tasks.length > 1 ? planDay(tasks, { ...options, optimizeOrder: false }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, tasks],
  )
  // ── On the move: what is left, planned from here and now ──
  const doneIds = useMemo(
    () => (store.progress && store.progress.day === today ? store.progress.done : []),
    [store.progress, today],
  )
  const moving = store.moving && store.tasks.length > 0 && !!today
  const live = useMemo(
    () => {
      if (!moving) return null
      const left = tasks.filter((x) => !doneIds.includes(x.id))
      return planFromHere(left, { ...options, startMin: nowMin, optimizeOrder: store.optimizeOrder })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [moving, tasks, doneIds, nowMin, weekday, travelMode, store.optimizeOrder, store.returnToStart, start],
  )

  const livePlan: DayPlan | null = live?.plan ?? null

  const savedMin =
    plan && asListed && asListed.stops.length === plan.stops.length ? Math.max(0, asListed.finishAt - plan.finishAt) : 0

  // Route alerts: the server's copy of what is left, while on the move.
  const here = store.progress?.day === today ? store.progress.here ?? null : null
  useRouteAlertsSync({
    ready: !isLoading && !!today,
    moving,
    day: today,
    stops: livePlan?.stops ?? NO_STOPS,
    bookings: store.bookings,
    here,
  })

  const taskById = new Map(store.tasks.map((s) => [s.id, s]))
  const itemByTenant = useMemo(() => new Map(items.map((i) => [i.tenant.id, i])), [items])
  const sheetStopOf = (s: PlannedStop): SheetStop => ({
    taskId: s.taskId,
    tenantId: s.candidate.tenantId,
    tenantName: s.candidate.tenantName,
    branchId: s.candidate.branchId,
    branchName: s.candidate.branchName,
    arriveMin: s.startAt,
  })
  // A route alert opened: ?stop= shows that stop, ?move= opens "move it" for its booking.
  const router = useRouter()
  const [alertLink, setAlertLink] = useState<AlertLinkTarget | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  useEffect(() => {
    if (!alertLink || isLoading || !startClock) return
    const s = (livePlan?.stops ?? plan?.stops ?? []).find((x) => x.taskId === alertLink.taskId)
    if (s && alertLink.kind === 'move') {
      const booking = (store.bookings[s.taskId] ?? []).find(
        (b) => (b.kind === 'reservation' || b.kind === 'appointment') && !!b.id && b.status !== 'cancelled',
      )
      if (booking) setMoveSheet({ stop: { ...sheetStopOf(s), arriveMin: s.arriveAt }, booking })
    }
    setFocus(s?.taskId ?? null)
    if (s) document.getElementById(`move-stop-${s.taskId}`)?.scrollIntoView?.({ block: 'center' })
    setAlertLink(null)
    router.replace('/plan', { scroll: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertLink, isLoading, startClock, livePlan, plan])

  const actionsFor = (tenantId: string, branchId: string) => {
    const item = itemByTenant.get(tenantId)
    const branch = item?.branches.find((b) => b.id === branchId)
    if (!item || !branch) return []
    return stopActions(item.tenant, branch)
  }
  const markers: MapMarker[] = [
    ...(plan?.stops ?? []).map((s, i) => ({
      id: `${s.taskId}-${i}`,
      position: s.candidate.point,
      emoji: String(i + 1),
      label: `${i + 1}. ${taskById.get(s.taskId)?.label ?? ''} — ${s.candidate.tenantName}`,
    })),
    ...(located ? [{ id: 'me', position: start, variant: 'user' as const, label: t('start') }] : []),
  ]
  const path = plan?.stops.length
    ? [start, ...plan.stops.map((s) => s.candidate.point), ...(store.returnToStart ? [start] : [])]
    : []
  // Stops for the navigation app: what is left when on the move, else the whole route.
  const routeStops = (moving ? livePlan?.stops : plan?.stops) ?? []
  const handoffStops: HandoffStop[] = [
    ...routeStops.map((s) => ({ point: s.candidate.point, label: s.candidate.tenantName })),
    ...(store.returnToStart && routeStops.length ? [{ point: start, label: t('start') }] : []),
  ]
  const handoffMode = travelMode !== 'auto' ? travelMode : routeStops.length && routeStops.every((s) => s.travelMode === 'walk') ? 'walk' : 'drive'
  const labelOf = (taskId: string) => taskById.get(taskId)?.label ?? ''

  const duration = (min: number) =>
    min >= 60 ? t('hoursMinutes', { hours: Math.floor(min / 60), minutes: Math.round(min % 60) }) : t('minutes', { minutes: Math.round(min) })

  return (
    <>
      <Header />
      <main id="main-content" className="mx-auto max-w-6xl px-4 py-6 pb-28">
        <Suspense fallback={null}>
          <AlertLink onLink={setAlertLink} />
        </Suspense>
        <div className="mb-4 space-y-2">
          <h1 className="flex items-center gap-2 font-[var(--font-display)] text-2xl font-semibold text-[var(--fg)]">
            <Route className="h-6 w-6 text-[var(--accent-text)]" aria-hidden="true" />
            {t('title')}
          </h1>
          <LocationChip />
        </div>

        {store.tasks.length === 0 ? (
          /* ── Screen 1: start without typing ── */
          <section aria-labelledby="plan-start-heading" className="mx-auto max-w-2xl space-y-5" data-testid="plan-start">
            <div className="space-y-1">
              <h2 id="plan-start-heading" className="text-xl font-semibold text-[var(--fg)]">{t('startTitle')}</h2>
              <p className="text-sm text-[var(--fg-muted)]">{t('startIntro')}</p>
            </div>
            <PlacePicker items={items} start={start} isLoading={isLoading} />
            {store.saved.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-[var(--fg-muted)]">{t('savedRoutes')}</h3>
                <ul className="space-y-2" data-testid="plan-saved-routes">
                  {store.saved.map((r) => (
                    <li key={r.id} className="flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3">
                      <Bookmark className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
                      <button type="button" onClick={() => store.loadRoute(r.id)} className="min-w-0 flex-1 text-start">
                        <span className="block truncate font-medium text-[var(--fg)]">{r.tasks.map((x) => x.label).join('، ')}</span>
                        <span className="text-xs text-[var(--fg-muted)]">{t('stopsCount', { count: r.tasks.length })}</span>
                      </button>
                      <button type="button" onClick={() => store.forgetRoute(r.id)} aria-label={t('forgetRoute')} className="rounded p-2 text-[var(--fg-muted)] hover:bg-[var(--card-hover)]">
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ) : moving ? (
          /* ── Screen 6: on the move ── */
          <OnTheMove
            stops={livePlan?.stops ?? []}
            done={doneIds.filter((id) => taskById.has(id)).map((id) => ({ taskId: id, label: labelOf(id) }))}
            total={store.tasks.length}
            from={start}
            located={located}
            missed={(livePlan?.skipped ?? []).map((s) => labelOf(s.taskId))}
            late={live?.late ?? {}}
            here={here}
            onHere={store.markHere}
            alerts={<RouteAlerts />}
            focus={focus}
            onMoveBooking={(s, booking) => setMoveSheet({ stop: { ...sheetStopOf(s), arriveMin: s.arriveAt }, booking })}
            actionsFor={(s) => actionsFor(s.candidate.tenantId, s.candidate.branchId)}
            bookingsFor={(id) => store.bookings[id] ?? []}
            duration={duration}
            onAction={(kind, s) => {
              const menuHref = actionsFor(s.candidate.tenantId, s.candidate.branchId).find((a) => a.kind === 'order' || a.kind === 'menu')?.href ?? ''
              setSheet({ kind, stop: sheetStopOf(s), menuHref })
            }}
            onNavigate={() => setHandoffOpen(true)}
            onDone={(id) => store.markDone(id, today)}
            onUndo={store.undoDone}
            onExit={store.stopMoving}
            summary={
              <DaySummary
                rows={doneIds.filter((id) => taskById.has(id)).map((id): SummaryRow => {
                  const spec = taskById.get(id)!
                  const item = spec.tenantId ? itemByTenant.get(spec.tenantId) : undefined
                  const branch = item?.branches.find((b) => b.id === spec.branchId)
                  return {
                    taskId: id,
                    label: spec.label,
                    branchName: branch?.name,
                    tenantId: spec.tenantId,
                    branchId: spec.branchId,
                    bookings: store.bookings[id] ?? [],
                    doneAt: store.progress?.doneAt?.[id],
                  }
                })}
                startedAt={store.progress?.startedAt}
                onSave={() => {
                  store.saveRoute()
                  toast.success(t('routeSaved'))
                }}
                onFinish={store.clear}
              />
            }
          />
        ) : (
          /* ── Screen 3: the route, each stop with what its business offers ── */
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <section aria-labelledby="plan-result-heading" className="space-y-4" aria-live="polite">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="plan-result-heading" className="text-lg font-semibold text-[var(--fg)]">{t('resultHeading')}</h2>
                {plan && plan.stops.length > 0 && (
                  <p className="text-sm text-[var(--fg-muted)]" data-testid="plan-summary">
                    {t('timeRange', { start: startClock, end: formatClock(plan.finishAt) })} ·{' '}
                    {t('summary', { travel: duration(plan.totalTravelMin), wait: duration(plan.totalWaitMin), stops: plan.stops.length })}
                  </p>
                )}
              </div>
              {!located && (
                <p className="rounded-xl bg-[var(--warning-subtle)] px-3 py-2 text-sm text-[var(--warning-text)]">{t('approxStart')}</p>
              )}
              {savedMin > 0 && (
                <p className="inline-flex items-center gap-1 text-sm font-medium text-[var(--success-text)]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {t('saved', { time: duration(savedMin) })}
                </p>
              )}
              {plan && plan.stops.length > 0 && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => store.startMoving(localDay())}
                    className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] text-base font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                  >
                    <Play className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
                    {doneIds.length ? t('moveResume') : t('moveStart')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHandoffOpen(true)}
                    className="inline-flex min-h-[52px] items-center gap-1.5 rounded-2xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--card-hover)]"
                  >
                    <Navigation className="h-4 w-4" aria-hidden="true" />
                    {t('navApp')}
                  </button>
                </div>
              )}
              {plan && plan.stops.length === 0 && <p className="text-sm text-[var(--fg-muted)]">{t('nothingFits')}</p>}

              <ol className="space-y-2" data-testid="plan-timeline">
                {(plan?.stops ?? []).map((s, i) => {
                  const Icon = MODE_ICONS[s.travelMode]
                  const spec = taskById.get(s.taskId)
                  const actions = actionsFor(s.candidate.tenantId, s.candidate.branchId)
                  const sheetStop = sheetStopOf(s)
                  const menuHref = actions.find((a) => a.kind === 'order' || a.kind === 'menu')?.href ?? ''
                  const bookings = store.bookings[s.taskId] ?? []
                  return (
                    <li key={`${s.taskId}-${i}`} className="space-y-2">
                      <p className="flex items-center gap-2 ps-3 text-xs text-[var(--fg-muted)]">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        {s.travelMin > 0 ? t('leg', { time: duration(s.travelMin) }) : t('sameSpot')}
                        {s.waitMin > 0 && <span className="text-[var(--warning-text)]">· {t('wait', { time: duration(s.waitMin) })}</span>}
                      </p>
                      <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3" data-testid="plan-stop">
                        <div className="flex items-start gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-sm font-bold text-[var(--accent-fg)]">{i + 1}</span>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[var(--fg)]">
                              {s.candidate.emoji} {s.candidate.tenantName}
                              <span className="font-normal text-[var(--fg-muted)]"> · {s.candidate.branchName}</span>
                            </p>
                            <p className="text-sm text-[var(--fg)]">
                              {t('timeRange', { start: formatClock(s.startAt), end: formatClock(s.leaveAt) })}
                            </p>
                            {s.hoursUnknown && <p className="text-xs text-[var(--fg-subtle)]">{t('hoursUnknown')}</p>}
                            {bookings.length > 0 && (
                              <ul className="mt-1.5 flex flex-wrap gap-1.5" data-testid="plan-stop-bookings">
                                {bookings.map((b, bi) => (
                                  <li key={bi} className="inline-flex items-center gap-1 rounded-full bg-[var(--success-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--success-text)]">
                                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    {b.kind === 'reservation'
                                      ? t(b.status === 'pending' ? 'bookedReservationPending' : 'bookedReservation', { time: dt.clock(b.at) })
                                      : b.kind === 'appointment'
                                      ? t(b.status === 'pending' ? 'bookedAppointmentPending' : 'bookedAppointment', { time: dt.clock(b.at) })
                                      : b.at ? t('bookedOrder', { time: dt.clock(b.at) }) : t('bookedOrderAsap')}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                          {spec && (
                            <button type="button" onClick={() => store.removeTask(spec.id)} aria-label={t('remove', { label: spec.label })} className="rounded p-2 text-[var(--fg-muted)] hover:bg-[var(--card-hover)]">
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2" data-testid="plan-stop-actions">
                          {actions.map((a) => {
                            const AIcon = ACTION_ICONS[a.kind]
                            const cls = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-sm text-[var(--fg)] hover:bg-[var(--card-hover)]'
                            const body = (<><AIcon className="h-4 w-4" aria-hidden="true" />{t(`actions.${a.kind}`)}</>)
                            if (a.kind === 'order' || a.kind === 'reserve') {
                              const kind = a.kind
                              return (
                                <button key={a.kind} type="button" className={cls} onClick={() => setSheet({ kind, stop: sheetStop, menuHref })}>
                                  {body}
                                </button>
                              )
                            }
                            return a.kind === 'call'
                              ? <a key={a.kind} href={a.href} className={cls}>{body}</a>
                              : <Link key={a.kind} href={a.href} className={cls}>{body}</Link>
                          })}
                          <DirectionsButton
                            latitude={s.candidate.point.lat}
                            longitude={s.candidate.point.lng}
                            name={s.candidate.tenantName}
                            address={s.candidate.address}
                            emoji={s.candidate.emoji}
                          />
                        </div>
                        {spec && (
                          <details className="text-xs text-[var(--fg-muted)]">
                            <summary className="cursor-pointer select-none">{t('stopTimes')}</summary>
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                              <label className="inline-flex items-center gap-1">
                                <Hourglass className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('stayFor')}
                                <input
                                  type="number" min={5} max={480} step={5}
                                  value={spec.durationMin ?? tasks.find((x) => x.id === spec.id)?.durationMin ?? ''}
                                  onChange={(e) => store.updateTask(spec.id, { durationMin: e.target.value ? Number(e.target.value) : null })}
                                  className="w-16 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[var(--fg)]"
                                />
                                {t('minShort')}
                              </label>
                              <label className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('atTime')}
                                <input
                                  type="time"
                                  value={spec.at ?? ''}
                                  onChange={(e) => store.updateTask(spec.id, { at: e.target.value || null })}
                                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[var(--fg)]"
                                />
                              </label>
                              {!store.optimizeOrder && (
                                <span className="inline-flex">
                                  <button type="button" onClick={() => store.moveTask(spec.id, -1)} aria-label={t('moveUp')} className="rounded p-1.5 hover:bg-[var(--card-hover)]"><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
                                  <button type="button" onClick={() => store.moveTask(spec.id, 1)} aria-label={t('moveDown')} className="rounded p-1.5 hover:bg-[var(--card-hover)]"><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
                                </span>
                              )}
                            </div>
                          </details>
                        )}
                      </div>
                    </li>
                  )
                })}
                {store.returnToStart && plan && plan.stops.length > 0 && (
                  <li className="flex items-center gap-2 ps-3 text-xs text-[var(--fg-muted)]">
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('backHome', { time: duration(plan.returnTravelMin), at: formatClock(plan.finishAt) })}
                  </li>
                )}
              </ol>

              {plan && plan.skipped.length > 0 && (
                <div className="rounded-2xl border border-[var(--warning-border,var(--border))] bg-[var(--warning-subtle)] p-3 text-sm text-[var(--warning-text)]" data-testid="plan-skipped">
                  <p className="flex items-center gap-1 font-medium">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    {t('skippedHeading')}
                  </p>
                  <ul className="mt-1 space-y-1">
                    {plan.skipped.map((s) => (
                      <li key={s.taskId} className="flex items-center justify-between gap-2">
                        <span>{taskById.get(s.taskId)?.label}: {t(`skip_${s.reason}`)}</span>
                        <button type="button" onClick={() => store.removeTask(s.taskId)} aria-label={t('remove', { label: taskById.get(s.taskId)?.label ?? '' })} className="rounded p-1.5 hover:bg-[var(--card-hover)]">
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {adding ? (
                <div className="space-y-2 rounded-2xl border border-[var(--border)] p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-[var(--fg)]">{t('addAnother')}</p>
                    <button type="button" onClick={() => setAdding(false)} aria-label={t('closeAdd')} className="rounded p-1.5 hover:bg-[var(--card-hover)]"><X className="h-4 w-4" aria-hidden="true" /></button>
                  </div>
                  <PlacePicker items={items} start={start} isLoading={isLoading} />
                </div>
              ) : (
                <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--border)] text-sm font-medium text-[var(--fg)] hover:bg-[var(--card-hover)]">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('addAnother')}
                </button>
              )}

              <details className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
                <summary className="flex cursor-pointer select-none items-center gap-2 font-medium text-[var(--fg)]">
                  <Settings2 className="h-4 w-4" aria-hidden="true" />
                  {t('routeSettings')}
                </summary>
                <fieldset className="mt-3 space-y-3">
                  <legend className="sr-only">{t('optionsLegend')}</legend>
                  <label className="flex items-center justify-between gap-2">
                    <span>{t('startTime')}</span>
                    <input type="time" value={startClock} onChange={(e) => setStartClock(e.target.value)} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1" />
                  </label>
                  <div role="radiogroup" aria-label={tDir('travelModeAria')} className="flex flex-wrap gap-2">
                    {(['auto', ...TRAVEL_MODES] as TravelModePreference[]).map((m) => {
                      const Icon = m === 'auto' ? Sparkles : MODE_ICONS[m]
                      return (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={travelMode === m}
                          onClick={() => setTravelMode(m)}
                          className={cn(
                            'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs',
                            travelMode === m ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]' : 'border-[var(--border)]',
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          {m === 'auto' ? t('modeAuto') : tDir(`mode_${m}`)}
                        </button>
                      )
                    })}
                  </div>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={store.optimizeOrder} onChange={(e) => store.setOptimizeOrder(e.target.checked)} />
                    {t('optimizeOrder')}
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={store.returnToStart} onChange={(e) => store.setReturnToStart(e.target.checked)} />
                    {t('returnToStart')}
                  </label>
                  <button type="button" onClick={store.clear} className="text-xs text-[var(--fg-muted)] hover:underline">
                    {t('clearAll')}
                  </button>
                </fieldset>
              </details>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    store.saveRoute()
                    toast.success(t('routeSaved'))
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--card-hover)]"
                >
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                  {t('saveRoute')}
                </button>
              </div>
            </section>

            {plan && plan.stops.length > 0 && (
              <section aria-label={t('mapAria')} className="lg:sticky lg:top-20 lg:self-start">
                <MapViewLazy
                  center={plan.stops[0].candidate.point}
                  zoom={13}
                  markers={markers}
                  routes={located ? [{ id: 'day', points: path, dashed: true }] : [{ id: 'day', points: path.slice(1, store.returnToStart ? -1 : undefined), dashed: true }]}
                  fitMarkersKey={markers.map((m) => m.id + m.position.lat).join('|')}
                  fitPoints={markers.map((m) => m.position)}
                  ariaLabel={t('mapAria')}
                  className="h-56 w-full overflow-hidden rounded-2xl border border-[var(--border)] lg:h-[28rem]"
                />
              </section>
            )}
          </div>
        )}
      </main>
      {sheet?.kind === 'reserve' && <ReserveSheet stop={sheet.stop} onClose={closeSheet} />}
      {sheet?.kind === 'order' && <OrderSheet stop={sheet.stop} menuHref={sheet.menuHref} onClose={closeSheet} />}
      {moveSheet && <MoveBookingSheet stop={moveSheet.stop} booking={moveSheet.booking} onClose={closeMoveSheet} />}
      {handoffOpen && handoffStops.length > 0 && <HandoffSheet stops={handoffStops} mode={handoffMode} onClose={closeHandoff} />}
      <Footer />
    </>
  )
}
