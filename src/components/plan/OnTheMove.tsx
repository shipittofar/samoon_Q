'use client'

/**
 * Screen 6: on the move. One stop at a time, big buttons, the arrival time
 * worked out again from where the customer is now. Ordering, reserving and
 * calling happen right here; only turn-by-turn directions go to a
 * navigation app (screen 7), and the route waits here for the way back.
 */
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import {
  CalendarCheck, CheckCircle2, ChevronLeft, Navigation, PartyPopper, Phone, RotateCcw, ShoppingBag, UtensilsCrossed, type LucideIcon,
} from 'lucide-react'
import type { PlannedStop } from '@/lib/planner/plan'
import { formatClock } from '@/lib/planner/plan'
import type { StopAction, StopActionKind } from '@/lib/planner/stop-actions'
import type { StopBooking } from '@/stores/day-plan-store'
import { formatDistance } from '@/lib/travel'
import { distanceKm } from '@/lib/geo'
import type { GeoPoint } from '@/types/branch'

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
  onAction: (kind: 'order' | 'reserve', stop: PlannedStop) => void
  onNavigate: () => void
  onDone: (taskId: string) => void
  onUndo: (taskId: string) => void
  onExit: () => void
  onFinish: () => void
  onSave: () => void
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

      {next ? (
        <>
          <NextStopCard {...p} next={next} tNear={tNear} />
          {p.stops.length > 1 && (
            <div className="space-y-1.5">
              <h3 className="text-sm font-medium text-[var(--fg-muted)]">{t('moveThen')}</h3>
              <ol className="space-y-1.5" data-testid="move-later">
                {p.stops.slice(1).map((s) => (
                  <li key={s.taskId} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-sm">
                    <span className="truncate text-[var(--fg)]">{s.candidate.emoji} {s.candidate.tenantName}</span>
                    <span className="shrink-0 text-[var(--fg-muted)]">{formatClock(s.startAt)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 text-center" data-testid="move-finished">
          <PartyPopper className="mx-auto h-8 w-8 text-[var(--accent-text)]" aria-hidden="true" />
          <p className="text-[var(--fg)]">{t('moveFinishedText', { count: p.done.length })}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={p.onSave} className="inline-flex min-h-[48px] items-center rounded-xl border border-[var(--border)] px-4 text-sm font-medium text-[var(--fg)]">
              {t('saveRoute')}
            </button>
            <button type="button" onClick={p.onFinish} className="inline-flex min-h-[48px] items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]">
              {t('moveEndRoute')}
            </button>
          </div>
        </div>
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
  const actions = p.actionsFor(next)
  const bookings = p.bookingsFor(next.taskId)
  const dist = p.located ? formatDistance(distanceKm(p.from, next.candidate.point)) : null
  const tile = 'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--border)] px-2 text-sm font-medium text-[var(--fg)] hover:bg-[var(--card-hover)]'

  return (
    <div className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm" data-testid="move-next">
      <div>
        <p className="text-xl font-semibold text-[var(--fg)]">
          {next.candidate.emoji} {next.candidate.tenantName}
        </p>
        <p className="text-sm text-[var(--fg-muted)]">{next.candidate.branchName}</p>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-3xl font-bold text-[var(--fg)]" data-testid="move-eta">{formatClock(next.arriveAt)}</p>
        <p className="text-sm text-[var(--fg-muted)]">
          {next.travelMin > 0 ? t('moveArriveIn', { time: p.duration(next.travelMin) }) : t('sameSpot')}
          {dist && ` · ${tNear(`distance_${dist.unit}`, { value: dist.value })}`}
        </p>
      </div>
      {!p.located && <p className="text-xs text-[var(--fg-subtle)]">{t('moveApprox')}</p>}
      {next.waitMin > 0 && <p className="text-sm text-[var(--warning-text)]">{t('moveStartsAt', { time: formatClock(next.startAt) })}</p>}
      {bookings.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {bookings.map((b, i) => (
            <li key={i} className="inline-flex items-center gap-1 rounded-full bg-[var(--success-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--success-text)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {b.kind === 'reservation' ? t('bookedReservation', { time: b.at }) : b.at ? t('bookedOrder', { time: b.at }) : t('bookedOrderAsap')}
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={p.onNavigate}
        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] text-base font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
      >
        <Navigation className="h-5 w-5" aria-hidden="true" />
        {t('moveNavigate')}
      </button>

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
    </div>
  )
}
