'use client'

/**
 * Kitchen display: one branch's orders in three columns — new (accepted),
 * preparing, ready. The kitchen starts an order and marks it ready; serving
 * stays with the floor staff. Refetched on every order event of the console
 * socket; waiting times count from the server's clock, not the device's.
 */
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { Ltr } from '@/components/ui'
import { usePermission } from '@/hooks'
import { useKitchenQueue, useKitchenStep } from '@/hooks/kitchen'
import { useDateTime } from '@/i18n/hooks'
import { branchTimeZone } from '@/lib/datetime'
import {
  KITCHEN_COLUMNS,
  KITCHEN_NEXT,
  type KitchenOrder,
  type KitchenOrderStatus,
} from '@/services/kitchen.service'

/** An order still being made after this many minutes (or its own estimate) is late. */
const DEFAULT_LATE_MINUTES = 20

const COLUMN_LABEL: Record<KitchenOrderStatus, string> = {
  accepted: 'columnAccepted',
  preparing: 'columnPreparing',
  ready: 'columnReady',
}

const COLUMN_COLOR: Record<KitchenOrderStatus, string> = {
  accepted: 'border-t-[var(--warning)]',
  preparing: 'border-t-[var(--info)]',
  ready: 'border-t-[var(--success)]',
}

/** The short number staff call out: the last part of ORD-20261214-0042. */
function shortNumber(orderNumber: string): string {
  const parts = orderNumber.split('-')
  return parts[parts.length - 1] || orderNumber
}

function minutesSince(iso: string | null, nowMs: number): number | null {
  if (!iso) return null
  return Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 60_000))
}

/** A short beep for a new order (no audio file to load). */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.2, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.6)
    osc.onended = () => { ctx.close().catch(() => {}) }
  } catch {
    // No sound is fine.
  }
}

interface KitchenCardProps {
  order: KitchenOrder
  nowMs: number
  timeZone: string
  canStep: boolean
  busy: boolean
  onStep: (order: KitchenOrder, status: KitchenOrderStatus) => void
}

function KitchenCard({ order, nowMs, timeZone, canStep, busy, onStep }: KitchenCardProps) {
  const t = useTranslations('kitchen')
  const dt = useDateTime()
  const since = order.status === 'ready' ? order.ready_since : order.status === 'preparing' ? order.preparing_at : order.accepted_at
  const waiting = minutesSince(since ?? order.accepted_at, nowMs)
  const total = minutesSince(order.accepted_at, nowMs) ?? 0
  const late = order.status !== 'ready' && total >= (order.estimated_time ?? DEFAULT_LATE_MINUTES)
  const next = KITCHEN_NEXT[order.status]
  const where = order.order_type === 'dine_in' && order.table_number != null
    ? t('table', { number: order.table_number })
    : order.order_type === 'pickup' ? t('pickup') : order.order_type === 'delivery' ? t('delivery') : t('dineIn')

  return (
    <article
      aria-label={t('orderAria', { number: shortNumber(order.order_number) })}
      className={`rounded-lg bg-[var(--card)] border p-3 text-sm shadow-sm ${late ? 'border-[var(--danger)] border-s-4' : 'border-[var(--border)]'}`}
      data-testid="kitchen-card"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-lg font-bold">#<Ltr>{shortNumber(order.order_number)}</Ltr></span>
        <span className="text-base font-semibold">{where}</span>
      </div>
      {order.customer_name && <div className="text-xs text-[var(--fg-muted)]">{order.customer_name}</div>}

      <ul className="mt-2 space-y-1">
        {order.items.map((it, i) => (
          <li key={i}>
            <div className="flex gap-2 text-base">
              <span className="font-bold">{it.quantity}×</span>
              <span>{it.name}</span>
            </div>
            {it.extras.length > 0 && (
              <div className="ps-6 text-xs text-[var(--fg-muted)]">+ {it.extras.join('، ')}</div>
            )}
            {it.notes && (
              <div className="ms-6 mt-0.5 rounded bg-[var(--warning-subtle)] px-2 py-0.5 text-xs text-[var(--warning-text)]">{it.notes}</div>
            )}
          </li>
        ))}
      </ul>
      {order.notes && (
        <div className="mt-2 rounded bg-[var(--warning-subtle)] px-2 py-1 text-xs text-[var(--warning-text)]">
          {t('note')}: {order.notes}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
        <span className={late ? 'font-bold text-[var(--danger-text)]' : ''}>
          {t('minutes', { minutes: waiting ?? 0 })}{late ? ` · ${t('late')}` : ''}
        </span>
        {order.ready_at && (
          <span className="font-medium text-[var(--warning-text)]">
            {t('readyBy', { time: dt.format(order.ready_at, 'time', branchTimeZone(timeZone)) })}
          </span>
        )}
      </div>

      {canStep && next && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onStep(order, next)}
          className={`mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-3 text-base font-semibold transition-colors disabled:opacity-60 ${
            next === 'ready'
              ? 'bg-[var(--success)] text-white hover:opacity-90'
              : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90'
          }`}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {next === 'preparing' ? t('start') : t('markReady')}
        </button>
      )}
      {order.status === 'ready' && (
        <div className="mt-2 text-center text-xs font-medium text-[var(--success-text)]">{t('readyWaiting')}</div>
      )}
    </article>
  )
}

interface KitchenDisplayProps {
  branchId: string
  tenantId: string
  /** Fallback refetch when the socket is down; 0 = only on order events. */
  refetchMs?: number
  /** Beep when a new order arrives. */
  sound?: boolean
}

export function KitchenDisplay({ branchId, tenantId, refetchMs = 30_000, sound = false }: KitchenDisplayProps) {
  const t = useTranslations('kitchen')
  const dt = useDateTime()
  const { data, isLoading, isError, dataUpdatedAt, refetch } = useKitchenQueue(tenantId, branchId, refetchMs)
  const step = useKitchenStep(tenantId, branchId)
  const canManage = usePermission('kitchen.manage')
  const canManageOrders = usePermission('orders.manage')
  const canStep = canManage || canManageOrders
  const [failedId, setFailedId] = useState<string | null>(null)

  // Waiting times tick each 30 s, on the server's clock.
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])
  const offsetMs = data ? Date.parse(data.server_time) - dataUpdatedAt : 0
  const nowMs = Math.max(tick, dataUpdatedAt) + offsetMs

  // A new order (not seen before on this screen) beeps.
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!data) return
    const ids = data.orders.filter((o) => o.status === 'accepted').map((o) => o.id)
    if (seen.current === null) {
      seen.current = new Set(ids)
      return
    }
    const fresh = ids.filter((id) => !seen.current!.has(id))
    ids.forEach((id) => seen.current!.add(id))
    if (fresh.length > 0 && sound) beep()
  }, [data, sound])

  const onStep = (order: KitchenOrder, status: KitchenOrderStatus) => {
    setFailedId(null)
    step.mutate(
      { orderId: order.id, status },
      { onError: () => { setFailedId(order.id); refetch() } },
    )
  }

  if (!branchId || !tenantId) return <div className="p-4 text-sm text-[var(--fg-muted)]">{t('selectBranch')}</div>
  if (isLoading) return <div className="p-4 text-sm text-[var(--fg-muted)]">{t('loading')}</div>
  if (isError || !data) {
    return (
      <div className="p-4 text-sm text-[var(--danger-text)]">
        {t('failed')}{' '}
        <button type="button" className="underline" onClick={() => refetch()}>{t('retry')}</button>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
        <span>{t('updated', { time: dt.format(dataUpdatedAt, 'timeSeconds') })}</span>
        {data.pending_count > 0 && (
          <Link
            href="/console/orders"
            className="rounded-full bg-[var(--warning-subtle)] px-3 py-1 font-medium text-[var(--warning-text)] hover:underline"
          >
            {t('pendingWaiting', { count: data.pending_count })}
          </Link>
        )}
      </div>
      {failedId && (
        <div role="alert" className="mb-3 rounded-lg bg-[var(--danger-subtle)] px-3 py-2 text-sm text-[var(--danger-text)]">
          {t('stepFailed')}
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3" role="region" aria-label={t('columnsAria')}>
        {KITCHEN_COLUMNS.map((status) => {
          const orders = data.orders.filter((o) => o.status === status)
          return (
            <section
              key={status}
              aria-label={t('columnAria', { column: t(COLUMN_LABEL[status]), count: orders.length })}
              className={`rounded-lg border-t-4 ${COLUMN_COLOR[status]} bg-[var(--card-hover)] p-2`}
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <h2 className="text-sm font-bold">{t(COLUMN_LABEL[status])}</h2>
                <span className="rounded-full border bg-[var(--card)] px-2 text-xs" aria-hidden="true">{orders.length}</span>
              </div>
              <div className="space-y-2">
                {orders.length === 0 ? (
                  <div className="px-1 py-4 text-center text-xs text-[var(--fg-subtle)]">{t('empty')}</div>
                ) : (
                  orders.map((o) => (
                    <KitchenCard
                      key={o.id}
                      order={o}
                      nowMs={nowMs}
                      timeZone={data.time_zone}
                      canStep={canStep}
                      busy={step.isPending && step.variables?.orderId === o.id}
                      onStep={onStep}
                    />
                  ))
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
