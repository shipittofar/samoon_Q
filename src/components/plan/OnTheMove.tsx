'use client'

/**
 * Screen 6: on the move. One stop at a time, big buttons, the arrival time
 * worked out again from where the customer is now. Ordering, reserving and
 * calling happen right here; only turn-by-turn directions go to a
 * navigation app (screen 7), and the route waits here for the way back.
 * Screen 8: back on the page near the next stop, it asks "here?"; once there,
 * the order number / table code to show at the counter comes first.
 * Screen 9: late for a booked time → move the table, or call.
 */
import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import Link from 'next/link'
import {
  AlarmClock, CalendarCheck, CheckCircle2, ChevronLeft, MapPin, Navigation, Phone, RotateCcw, ShoppingBag, UtensilsCrossed, type LucideIcon,
} from 'lucide-react'
import type { PlannedStop } from '@/lib/planner/plan'
import { formatClock } from '@/lib/planner/plan'
import type { StopAction, StopActionKind } from '@/lib/planner/stop-actions'
import type { StopBooking } from '@/stores/day-plan-store'
import { formatDistance } from '@/lib/travel'
import { distanceKm } from '@/lib/geo'
import type { GeoPoint } from '@/types/branch'
import type { LateStop } from '@/lib/planner/live'
import { cn } from '@/utils'

/** Within this distance of a stop, coming back to the page asks "here?". */
export const ARRIVE_KM = 0.15

const ACTION_ICONS: Record<StopActionKind, LucideIcon> = { order: ShoppingBag, menu: UtensilsCrossed, reserve: CalendarCheck, call: Phone }

export interface OnTheMoveProps {
  /** Remaining stops, planned from the customer's position and the time now. */
  stops: readonly PlannedStop[]
  /** Stops already finished today, in the order they were done. */
  done: readonly { taskId: string; label: string }[]
  total: number
  from: GeoPoint
  located: boolean
  /** Tasks that no longer fit the day from here. */
  missed: readonly string[]
  actionsFor: (stop: PlannedStop) => StopAction[]
  bookingsFor: (taskId: string) => StopBooking[]
  duration: (min: number) => string
  /** Stops the customer will reach after their booked time. */
  late: Record<string, LateStop>
  /** The stop the customer said they reached. */
  here: string | null
  onHere: (taskId: string | null) => void
  onMoveBooking: (stop: PlannedStop, booking: StopBooking) => void
  onAction: (kind: 'order' | 'reserve', stop: PlannedStop) => void
  onNavigate: () => void
  onDone: (taskId: string) => void
  onUndo: (taskId: string) => void
  onExit: () => void
  /** Shown when every stop is done (screen 10). */
  summary: ReactNode
  /** Route alerts settings (the time-to-go lead). */
  alerts?: ReactNode
  /** A stop opened from a route alert: shown highlighted. */
  focus?: string | null
}

export function OnTheMove(p: OnTheMoveProps) {
  const t = useTranslations('planner')
  const tNear = useTranslations('nearby')
  const next = p.stops[0]
  const position = p.done.length + 1

  return (
    <section aria-labelledby="move-heading" className="mx-auto max-w-lg space-y-4" data-testid="plan-moving">
      <div className="flex items-center justify-between gap-2">
        <h2 id="move-heading" className="text-lg font-semibold text-[var(--fg)]">
          {next ? t('moveStopOf', { n: position, total: p.total }) : t('moveAllDone')}
        </h2>
        <button type="button" onClick={p.onExit} className="inline-flex min-h-[40px] items-center gap-1 rounded-full px-3 text-sm text-[var(--fg-muted)] hover:bg-[var(--card-hover)]">
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t('moveWholeRoute')}
        </button>
      </div>

      {next && p.alerts}

      {next ? (
        <>
          <NextStopCard {...p} next={next} tNear={tNear} />
          {p.stops.length > 1 && (
            <div className="space-y-1.5">
              <h3 className="text-sm font-medium text-[var(--fg-muted)]">{t('moveThen')}</h3>
              <ol className="space-y-1.5" data-testid="move-later">
                {p.stops.slice(1).map((s) => (
                  <li
                    key={s.taskId}
                    id={`move-stop-${s.taskId}`}
                    data-focus={p.focus === s.taskId || undefined}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm',
                      p.focus === s.taskId ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]' : 'border-[var(--border)]',
                    )}
                  >
                    <span className="truncate text-[var(--fg)]">{s.candidate.emoji} {s.candidate.tenantName}</span>
                    <span className="flex shrink-0 items-center gap-1.5 text-[var(--fg-muted)]">
                      {p.late[s.taskId] && (
                        <span className="rounded-full bg-[var(--warning-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--warning-text)]">{t('lateChip')}</span>
                      )}
                      {formatClock(s.startAt)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      ) : (
        p.summary
      )}

      {p.missed.length > 0 && (
        <p className="rounded-xl bg-[var(--warning-subtle)] px-3 py-2 text-sm text-[var(--warning-text)]" data-testid="move-missed">
          {t('moveMissed', { names: p.missed.join('، ') })}
        </p>
      )}

      {p.done.length > 0 && (
        <details className="text-sm" data-testid="move-done">
          <summary className="cursor-pointer select-none text-[var(--fg-muted)]">{t('moveDoneCount', { count: p.done.length })}</summary>
          <ul className="mt-2 space-y-1">
            {p.done.map((d) => (
              <li key={d.taskId} className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[var(--fg)]">
                  <CheckCircle2 className="h-4 w-4 text-[var(--success-text)]" aria-hidden="true" />
                  {d.label}
                </span>
                <button type="button" onClick={() => p.onUndo(d.taskId)} aria-label={t('moveUndo', { name: d.label })} className="inline-flex min-h-[36px] items-center gap-1 rounded-full px-2 text-xs text-[var(--fg-muted)] hover:bg-[var(--card-hover)]">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('moveUndoShort')}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function NextStopCard({ next, tNear, ...p }: OnTheMoveProps & { next: PlannedStop; tNear: ReturnType<typeof useTranslations> }) {
  const t = useTranslations('planner')
  const dt = useDateTime()
  const actions = p.actionsFor(next)
  const bookings = p.bookingsFor(next.taskId)
  const km = p.located ? distanceKm(p.from, next.candidate.point) : null
  const dist = km != null ? formatDistance(km) : null
  const isHere = p.here === next.taskId
  const [notYet, setNotYet] = useState<string | null>(null)
  const askHere = !isHere && km != null && km <= ARRIVE_KM && notYet !== next.taskId
  const late = p.late[next.taskId]
  const movable = bookings.find((b) => (b.kind === 'reservation' || b.kind === 'appointment') && b.id && b.status !== 'cancelled')
  const call = actions.find((a) => a.kind === 'call')
  const tile = 'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--border)] px-2 text-sm font-medium text-[var(--fg)] hover:bg-[var(--card-hover)]'

  return (
    <div className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm" data-testid="move-next">
      {askHere && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--accent-subtle,var(--bg-secondary))] p-3" role="status" data-testid="move-arrived">
          <MapPin className="h-5 w-5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-medium text-[var(--fg)]">{t('arrivedAsk', { name: next.candidate.tenantName })}</p>
          <button type="button" onClick={() => p.onHere(next.taskId)} className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]">
            {t('arrivedYes')}
          </button>
          <button type="button" onClick={() => setNotYet(next.taskId)} className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm text-[var(--fg-muted)]">
            {t('arrivedNotYet')}
          </button>
        </div>
      )}
      {isHere && (
        <p className="inline-flex items-center gap-1.5 rounded-full bg-[var(--success-subtle)] px-3 py-1 text-sm font-medium text-[var(--success-text)]" data-testid="move-here">
          <MapPin className="h-4 w-4" aria-hidden="true" />
          {t('youAreHere')}
        </p>
      )}
      <div>
        <p className="text-xl font-semibold text-[var(--fg)]">
          {next.candidate.emoji} {next.candidate.tenantName}
        </p>
        <p className="text-sm text-[var(--fg-muted)]">{next.candidate.branchName}</p>
      </div>
      {!isHere && (
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-3xl font-bold text-[var(--fg)]" data-testid="move-eta">{formatClock(next.arriveAt)}</p>
        <p className="text-sm text-[var(--fg-muted)]">
          {next.travelMin > 0 ? t('moveArriveIn', { time: p.duration(next.travelMin) }) : t('sameSpot')}
          {dist && ` · ${tNear(`distance_${dist.unit}`, { value: dist.value })}`}
        </p>
      </div>
      )}
      {!isHere && !p.located && <p className="text-xs text-[var(--fg-subtle)]">{t('moveApprox')}</p>}
      {!isHere && !late && next.waitMin > 0 && <p className="text-sm text-[var(--warning-text)]">{t('moveStartsAt', { time: formatClock(next.startAt) })}</p>}

      {late && !isHere && (
        <div className="space-y-2 rounded-2xl border border-[var(--warning-border,var(--border))] bg-[var(--warning-subtle)] p-3" data-testid="move-late">
          <p className="flex items-start gap-2 text-sm font-medium text-[var(--warning-text)]">
            <AlarmClock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {movable?.kind === 'appointment'
              ? t('lateForAppointment', { at: formatClock(late.at), eta: formatClock(late.eta) })
              : movable
              ? t('lateForTable', { at: formatClock(late.at), eta: formatClock(late.eta) })
              : t('lateForTime', { at: formatClock(late.at), eta: formatClock(late.eta) })}
          </p>
          <div className="flex flex-wrap gap-2">
            {movable && (
              <button type="button" onClick={() => p.onMoveBooking(next, movable)} className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]">
                {movable.kind === 'appointment' ? t('moveMyAppointment') : t('moveMyTable')}
              </button>
            )}
            {call && (
              <a href={call.href} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 text-sm font-medium text-[var(--fg)]">
                <Phone className="h-4 w-4" aria-hidden="true" />
                {t('lateCall')}
              </a>
            )}
          </div>
        </div>
      )}

      {bookings.length > 0 && (
        isHere ? (
          /* At the counter: what to show the staff, big. */
          <ul className="space-y-2" data-testid="move-show-staff">
            {bookings.map((b, i) => (
              <li key={i} className="rounded-2xl bg-[var(--success-subtle)] px-4 py-3 text-[var(--success-text)]">
                <span className="block text-xs">{b.kind === 'order' ? t('showOrder') : b.kind === 'appointment' ? t('showAppointment', { time: dt.clock(b.at) }) : t('showTable', { time: dt.clock(b.at) })}</span>
                <span className="block text-2xl font-bold tracking-wide" dir="ltr">{b.ref || '—'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {bookings.map((b, i) => (
              <li key={i} className="inline-flex items-center gap-1 rounded-full bg-[var(--success-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--success-text)]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {b.kind === 'reservation' ? t('bookedReservation', { time: dt.clock(b.at) }) : b.kind === 'appointment' ? t('bookedAppointment', { time: dt.clock(b.at) }) : b.at ? t('bookedOrder', { time: dt.clock(b.at) }) : t('bookedOrderAsap')}
              </li>
            ))}
          </ul>
        )
      )}

      {!isHere && (
        <button
          type="button"
          onClick={p.onNavigate}
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] text-base font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
        >
          <Navigation className="h-5 w-5" aria-hidden="true" />
          {t('moveNavigate')}
        </button>
      )}

      {actions.length > 0 && (
        <div className="grid grid-cols-3 gap-2" data-testid="move-actions">
          {actions.map((a) => {
            const Icon = ACTION_ICONS[a.kind]
            const body = (<><Icon className="h-5 w-5" aria-hidden="true" />{t(`actions.${a.kind}`)}</>)
            if (a.kind === 'order' || a.kind === 'reserve') {
              const kind = a.kind
              return <button key={a.kind} type="button" className={tile} onClick={() => p.onAction(kind, next)}>{body}</button>
            }
            return a.kind === 'call'
              ? <a key={a.kind} href={a.href} className={tile}>{body}</a>
              : <Link key={a.kind} href={a.href} className={tile}>{body}</Link>
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => p.onDone(next.taskId)}
        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-[var(--success-text)] text-base font-semibold text-[var(--success-text)] hover:bg-[var(--success-subtle)]"
      >
        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        {t('moveDone')}
      </button>
      {!isHere && !askHere && (
        <button type="button" onClick={() => p.onHere(next.taskId)} className="mx-auto block min-h-[40px] px-3 text-sm text-[var(--fg-muted)] underline-offset-4 hover:underline">
          {t('arrivedManual')}
        </button>
      )}
    </div>
  )
}
