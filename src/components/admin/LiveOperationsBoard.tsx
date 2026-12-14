'use client'

/**
 * Live operations board: what is happening at one branch right now. Counts
 * for the branch's day, open orders by status, and today's reservations
 * still to come or seated. Refetched on every order, reservation and
 * waitlist event of the console socket; ages count from the server's clock.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Ltr } from '@/components/ui'
import { useOperationsBoard } from '@/hooks/operations-board'
import { useDateTime } from '@/i18n/hooks'
import { branchTimeZone } from '@/lib/datetime'
import {
  BOARD_ORDER_COLUMNS,
  type BoardOrder,
  type BoardOrderStatus,
  type BoardReservation,
  type BoardStats,
} from '@/services/operations-board.service'

const COLUMN_COLOR: Record<BoardOrderStatus, string> = {
  pending: 'border-t-[var(--warning)]',
  accepted: 'border-t-[var(--accent)]',
  preparing: 'border-t-[var(--info)]',
  ready: 'border-t-[var(--success)]',
}

/** The short number staff call out: the last part of ORD-20261214-0042. */
function shortNumber(orderNumber: string): string {
  const parts = orderNumber.split('-')
  return parts[parts.length - 1] || orderNumber
}

function minutesSince(iso: string, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 60_000))
}

function Stat({ label, value, sub, alert = false }: { label: string; value: string | number; sub?: string; alert?: boolean }) {
  return (
    <div
      className={`rounded-lg border bg-[var(--card)] p-3 ${alert ? 'border-[var(--danger)]' : 'border-[var(--border)]'}`}
      data-testid="board-stat"
    >
      <div className="text-xs text-[var(--fg-muted)]">{label}</div>
      <div className={`text-2xl font-bold ${alert ? 'text-[var(--danger-text)]' : ''}`}>{value}</div>
      {sub && <div className="text-xs text-[var(--fg-subtle)]">{sub}</div>}
    </div>
  )
}

function StatsRow({ stats }: { stats: BoardStats }) {
  const t = useTranslations('operations')
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <Stat
        label={t('statOpenOrders')}
        value={stats.open_orders}
        sub={stats.pending_orders ? t('statPendingSub', { count: stats.pending_orders }) : undefined}
      />
      <Stat label={t('statLateOrders')} value={stats.late_orders} alert={stats.late_orders > 0} />
      <Stat
        label={t('statOrdersToday')}
        value={stats.orders_today}
        sub={t('statDoneSub', { done: stats.completed_today, cancelled: stats.cancelled_today })}
      />
      <Stat
        label={t('statAvgPrep')}
        value={stats.avg_prep_minutes == null ? '—' : t('minutes', { count: stats.avg_prep_minutes })}
      />
      <Stat
        label={t('statReservations')}
        value={stats.reservations_today}
        sub={t('statReservationsSub', { guests: stats.guests_expected, seated: stats.seated_now })}
        alert={stats.late_reservations > 0}
      />
      <Stat
        label={t('statWaitlist')}
        value={stats.waitlist_groups}
        sub={stats.waitlist_groups ? t('statWaitlistSub', { guests: stats.waitlist_guests }) : undefined}
      />
    </div>
  )
}

function OrderRow({ order, nowMs }: { order: BoardOrder; nowMs: number }) {
  const t = useTranslations('operations')
  const where = order.order_type === 'dine_in' && (order.table_label || order.table_number != null)
    ? t('table', { table: order.table_label || String(order.table_number) })
    : order.order_type === 'pickup' ? t('pickup') : order.order_type === 'delivery' ? t('delivery') : t('dineIn')
  const age = minutesSince(order.status_since, nowMs)
  return (
    <li data-testid="board-order">
      <Link
        href={`/console/orders/${order.id}`}
        aria-label={t('orderAria', { number: shortNumber(order.order_number) })}
        className={`block rounded-md border bg-[var(--card)] p-2 text-sm hover:bg-[var(--card-hover)] ${order.late ? 'border-[var(--danger)] border-s-4' : 'border-[var(--border)]'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">#<Ltr>{shortNumber(order.order_number)}</Ltr></span>
          <span className="text-xs text-[var(--fg-muted)]">{where}</span>
        </div>
        {order.customer_name && <div className="truncate text-xs text-[var(--fg-muted)]">{order.customer_name}</div>}
        <div className="mt-1 truncate text-xs text-[var(--fg-secondary)]">
          {order.items.map((it) => `${it.quantity}× ${it.name}`).join('، ')}
        </div>
        <div className={`mt-1 flex items-center gap-1 text-xs ${order.late ? 'font-semibold text-[var(--danger-text)]' : 'text-[var(--fg-muted)]'}`}>
          {order.late && <AlertTriangle className="h-3 w-3" aria-hidden />}
          {order.late ? t('lateFor', { count: age }) : t('minutes', { count: age })}
        </div>
      </Link>
    </li>
  )
}

function OrdersBoard({ orders, nowMs }: { orders: BoardOrder[]; nowMs: number }) {
  const t = useTranslations('operations')
  const tStatus = useTranslations('order.status')
  return (
    <section aria-labelledby="board-orders" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="board-orders" className="font-semibold">{t('ordersTitle')}</h2>
        <Link href="/console/orders" className="text-xs text-[var(--info-text)] hover:underline">{t('allOrders')}</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {BOARD_ORDER_COLUMNS.map((status) => {
          const col = orders.filter((o) => o.status === status)
          return (
            <div key={status} className={`rounded-lg border border-t-4 bg-[var(--card-hover)] p-2 ${COLUMN_COLOR[status]}`} data-testid={`board-column-${status}`}>
              <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                <span>{tStatus(status)}</span>
                <span className="rounded-full bg-[var(--border)] px-2">{col.length}</span>
              </div>
              {col.length === 0 ? (
                <div className="text-xs italic text-[var(--fg-subtle)]">{t('none')}</div>
              ) : (
                <ul className="space-y-2">{col.map((o) => <OrderRow key={o.id} order={o} nowMs={nowMs} />)}</ul>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function ReservationRow({ reservation, timeZone }: { reservation: BoardReservation; timeZone: string }) {
  const t = useTranslations('operations')
  const tStatus = useTranslations('dashboard.reservationStatus')
  const dt = useDateTime()
  const flag = reservation.late ? t('notArrived') : reservation.arriving_soon ? t('arrivingSoon') : ''
  return (
    <li
      data-testid="board-reservation"
      className={`flex items-center gap-3 rounded-md border bg-[var(--card)] p-2 text-sm ${reservation.late ? 'border-[var(--danger)] border-s-4' : 'border-[var(--border)]'}`}
    >
      <span className="w-14 shrink-0 font-semibold">{dt.format(reservation.reserved_at, 'time', branchTimeZone(timeZone))}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate">{reservation.guest_name}</div>
        <div className="text-xs text-[var(--fg-muted)]">
          {t('party', { count: reservation.party_size })}
          {reservation.tables.length > 0 && <> · {t('tables', { tables: reservation.tables.join('، ') })}</>}
        </div>
      </div>
      <div className="shrink-0 text-end text-xs">
        <div>{tStatus(reservation.status)}</div>
        {flag && (
          <div className={reservation.late ? 'font-semibold text-[var(--danger-text)]' : 'text-[var(--info-text)]'}>{flag}</div>
        )}
      </div>
    </li>
  )
}

function ReservationsBoard({ reservations, timeZone }: { reservations: BoardReservation[]; timeZone: string }) {
  const t = useTranslations('operations')
  const seated = reservations.filter((r) => r.status === 'seated')
  const coming = reservations.filter((r) => r.status !== 'seated')
  return (
    <section aria-labelledby="board-reservations" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="board-reservations" className="font-semibold">{t('reservationsTitle')}</h2>
        <Link href="/console/reservations/live" className="text-xs text-[var(--info-text)] hover:underline">{t('liveFloor')}</Link>
      </div>
      <div>
        <h3 className="mb-1 text-xs font-semibold text-[var(--fg-muted)]">{t('comingUp', { count: coming.length })}</h3>
        {coming.length === 0 ? (
          <div className="text-xs italic text-[var(--fg-subtle)]">{t('none')}</div>
        ) : (
          <ul className="space-y-2">{coming.map((r) => <ReservationRow key={r.id} reservation={r} timeZone={timeZone} />)}</ul>
        )}
      </div>
      <div>
        <h3 className="mb-1 text-xs font-semibold text-[var(--fg-muted)]">{t('seatedNow', { count: seated.length })}</h3>
        {seated.length === 0 ? (
          <div className="text-xs italic text-[var(--fg-subtle)]">{t('none')}</div>
        ) : (
          <ul className="space-y-2">{seated.map((r) => <ReservationRow key={r.id} reservation={r} timeZone={timeZone} />)}</ul>
        )}
      </div>
    </section>
  )
}

interface LiveOperationsBoardProps {
  tenantId: string
  branchId: string
  refetchMs?: number
}

export function LiveOperationsBoard({ tenantId, branchId, refetchMs = 60_000 }: LiveOperationsBoardProps) {
  const t = useTranslations('operations')
  const dt = useDateTime()
  const { data, isLoading, isError, dataUpdatedAt, refetch } = useOperationsBoard(tenantId, branchId, refetchMs)
  const [tick, setTick] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  if (!tenantId || !branchId) {
    return <div className="p-6 text-sm text-[var(--fg-muted)]">{t('selectBranch')}</div>
  }
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-[var(--fg-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t('loading')}
      </div>
    )
  }
  if (isError || !data) {
    return (
      <div role="alert" className="flex items-center gap-3 p-6 text-sm text-[var(--danger-text)]">
        {t('failed')}
        <button type="button" onClick={() => refetch()} className="rounded border px-2 py-1 text-xs">{t('retry')}</button>
      </div>
    )
  }

  // Ages count on the server's clock: the device's may be wrong.
  const offsetMs = Date.parse(data.server_time) - dataUpdatedAt
  const nowMs = Math.max(tick, dataUpdatedAt) + offsetMs

  return (
    <div className="space-y-6">
      <StatsRow stats={data.stats} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <OrdersBoard orders={data.orders} nowMs={nowMs} />
        </div>
        <ReservationsBoard reservations={data.reservations} timeZone={data.time_zone} />
      </div>
      <div className="text-xs text-[var(--fg-subtle)]">
        {t('updated', { time: dt.format(new Date(dataUpdatedAt).toISOString(), 'time', branchTimeZone(data.time_zone)) })}
      </div>
    </div>
  )
}
