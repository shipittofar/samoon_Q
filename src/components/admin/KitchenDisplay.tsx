'use client'

/**
 * Kitchen display: one branch's orders in three columns — new (accepted),
 * preparing, ready. The kitchen starts an order and marks it ready; serving
 * stays with the floor staff. Refetched on every order event of the console
 * socket; waiting times count from the server's clock, not the device's.
 *
 * With timing on (branch setting), each dish shows when to put it on so the
 * whole order is ready together, and the cook starts and finishes dishes one
 * by one. With batch alerts on, the same dish in several orders, due within a
 * minute or two, is shown as one batch: start it together, or add to the pan
 * already on the fire. Both beep (when sound is on) as they come up.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Check, Flame, Layers, Loader2, RotateCcw } from 'lucide-react'
import { Ltr } from '@/components/ui'
import { usePermission } from '@/hooks'
import { useKitchenItemStep, useKitchenQueue, useKitchenStep } from '@/hooks/kitchen'
import { useDateTime } from '@/i18n/hooks'
import { branchTimeZone } from '@/lib/datetime'
import {
  KITCHEN_COLUMNS,
  KITCHEN_NEXT,
  type KitchenBatch,
  type KitchenItem,
  type KitchenItemStep,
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

/** Whole minutes from now until ``iso`` (rounded up; 0 or less = now). */
function minutesUntil(iso: string, nowMs: number): number {
  return Math.ceil((Date.parse(iso) - nowMs) / 60_000)
}

/** Cooking order of dishes: still to start first (soonest first), then on the fire, then done. */
function dishRank(it: KitchenItem): [number, number] {
  if (it.done_at) return [2, Date.parse(it.done_at)]
  if (it.started_at) return [1, Date.parse(it.started_at)]
  return [0, it.start_by ? Date.parse(it.start_by) : 0]
}

function sortDishes(items: KitchenItem[]): KitchenItem[] {
  return [...items].sort((a, b) => {
    const [ra, ta] = dishRank(a)
    const [rb, tb] = dishRank(b)
    return ra - rb || ta - tb
  })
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
  /** Timing is on: dishes show when to start, with their own buttons. */
  timing: boolean
  batches: Map<string, KitchenBatch>
  busyItems: Set<string>
  onItemStep: (itemIds: string[], step: KitchenItemStep) => void
}

interface KitchenDishProps {
  item: KitchenItem
  nowMs: number
  timing: boolean
  cooking: boolean
  batch: KitchenBatch | undefined
  canStep: boolean
  busy: boolean
  onItemStep: (itemIds: string[], step: KitchenItemStep) => void
}

/** One dish of an order: what to make, and (timing on) when to start it. */
function KitchenDish({ item, nowMs, timing, cooking, batch, canStep, busy, onItemStep }: KitchenDishProps) {
  const t = useTranslations('kitchen')
  const done = !!item.done_at
  const started = !!item.started_at
  const due = cooking && timing && !started && !done && !!item.start_by && minutesUntil(item.start_by, nowMs) <= 0
  let timingLabel: ReactNode = null
  if (cooking && timing && !done) {
    if (started && item.started_at && item.prep_minutes != null) {
      const left = minutesUntil(new Date(Date.parse(item.started_at) + item.prep_minutes * 60_000).toISOString(), nowMs)
      timingLabel = (
        <span className="inline-flex items-center gap-1 text-[var(--info-text)]">
          <Flame className="h-3 w-3" aria-hidden="true" />
          {left > 0 ? t('dishCookingLeft', { minutes: left }) : t('dishShouldBeDone')}
        </span>
      )
    } else if (item.start_by) {
      const wait = minutesUntil(item.start_by, nowMs)
      timingLabel = wait <= 0
        ? <span className="font-bold text-[var(--danger-text)]">{t('dishStartNow')}</span>
        : <span className="text-[var(--fg-muted)]">{t('dishStartIn', { minutes: wait })}</span>
    }
  }
  return (
    <li
      className={`rounded-md px-1 py-0.5 ${due ? 'bg-[var(--danger-subtle)]' : ''} ${done ? 'opacity-60' : ''}`}
      data-testid="kitchen-dish"
    >
      <div className="flex items-start justify-between gap-2">
        <div className={`flex gap-2 text-base ${done ? 'line-through' : ''}`}>
          <span className="font-bold">{item.quantity}×</span>
          <span>{item.name}</span>
        </div>
        {cooking && timing && canStep && item.id && !done && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onItemStep([item.id!], started ? 'ready' : 'start')}
            className={`shrink-0 inline-flex min-h-[36px] items-center gap-1 rounded-md px-2 text-xs font-semibold disabled:opacity-60 ${
              started ? 'bg-[var(--success)] text-white' : 'bg-[var(--accent)] text-[var(--accent-fg)]'
            }`}
          >
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : started ? <Check className="h-3 w-3" /> : <Flame className="h-3 w-3" />}
            {started ? t('dishReady') : t('dishStart')}
          </button>
        )}
        {cooking && timing && canStep && item.id && done && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onItemStep([item.id!], 'reset')}
            aria-label={t('dishUndo')}
            title={t('dishUndo')}
            className="shrink-0 inline-flex min-h-[36px] items-center rounded-md px-2 text-xs text-[var(--fg-muted)] hover:text-[var(--fg)]"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
      </div>
      {item.extras.length > 0 && (
        <div className="ps-6 text-xs text-[var(--fg-muted)]">+ {item.extras.join('، ')}</div>
      )}
      {item.notes && (
        <div className="ms-6 mt-0.5 rounded bg-[var(--warning-subtle)] px-2 py-0.5 text-xs text-[var(--warning-text)]">{item.notes}</div>
      )}
      {(timingLabel || (cooking && timing && item.prep_known === false) || (batch && !done)) && (
        <div className="ps-6 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          {timingLabel}
          {cooking && timing && item.prep_known === false && !done && (
            <span className="text-[var(--fg-subtle)]">{t('dishNoTime', { minutes: item.prep_minutes ?? 0 })}</span>
          )}
          {batch && !done && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-subtle)] px-2 font-medium text-[var(--accent-text)]">
              <Layers className="h-3 w-3" aria-hidden="true" />
              {t('dishInBatch', { name: batch.name, total: batch.total_quantity })}
            </span>
          )}
        </div>
      )}
    </li>
  )
}

function KitchenCard({ order, nowMs, timeZone, canStep, busy, onStep, timing, batches, busyItems, onItemStep }: KitchenCardProps) {
  const t = useTranslations('kitchen')
  const dt = useDateTime()
  const since = order.status === 'ready' ? order.ready_since : order.status === 'preparing' ? order.preparing_at : order.accepted_at
  const waiting = minutesSince(since ?? order.accepted_at, nowMs)
  const total = minutesSince(order.accepted_at, nowMs) ?? 0
  const late = order.status !== 'ready' && total >= (order.estimated_time ?? DEFAULT_LATE_MINUTES)
  const next = KITCHEN_NEXT[order.status]
  const cooking = order.status !== 'ready'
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

      {cooking && timing && order.target_at && (
        <div className="mt-1 text-xs font-medium text-[var(--fg-muted)]">
          {t('allReadyAt', { time: dt.format(order.target_at, 'time', branchTimeZone(timeZone)) })}
        </div>
      )}
      <ul className="mt-2 space-y-1">
        {(cooking && timing ? sortDishes(order.items) : order.items).map((it, i) => (
          <KitchenDish
            key={it.id ?? i}
            item={it}
            nowMs={nowMs}
            timing={timing}
            cooking={cooking}
            batch={it.batch ? batches.get(it.batch) : undefined}
            canStep={canStep}
            busy={!!it.id && busyItems.has(it.id)}
            onItemStep={onItemStep}
          />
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

interface KitchenBatchesProps {
  batches: KitchenBatch[]
  nowMs: number
  canStep: boolean
  busyItems: Set<string>
  onItemStep: (itemIds: string[], step: KitchenItemStep) => void
}

/** The same dish in several orders, due together: make it in one go. */
function KitchenBatches({ batches, nowMs, canStep, busyItems, onItemStep }: KitchenBatchesProps) {
  const t = useTranslations('kitchen')
  if (batches.length === 0) return null
  return (
    <section aria-label={t('batchesAria')} className="mb-3 space-y-2" data-testid="kitchen-batches">
      {batches.map((b) => {
        const toStart = b.lines.filter((l) => !l.started).map((l) => l.item_id)
        const adding = b.started_quantity > 0
        const add = b.total_quantity - b.started_quantity
        const wait = minutesUntil(b.start_at, nowMs)
        const busy = toStart.some((id) => busyItems.has(id))
        return (
          <div
            key={b.key}
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-s-4 border-[var(--accent)] bg-[var(--card)] px-3 py-2 shadow-sm"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-base font-bold">
                <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                {adding
                  ? t('batchAdd', { name: b.name, add, total: b.total_quantity })
                  : t('batchTogether', { name: b.name, total: b.total_quantity, orders: new Set(b.lines.map((l) => l.order_id)).size })}
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-[var(--fg-muted)]">
                {b.lines.map((l) => (
                  <span key={l.item_id} className={l.started ? 'line-through opacity-70' : ''}>
                    {l.table_number != null ? t('table', { number: l.table_number }) : <>#<Ltr>{shortNumber(l.order_number)}</Ltr></>}
                    {': '}{l.quantity}×{l.notes ? ` (${l.notes})` : ''}
                  </span>
                ))}
                {!adding && (
                  <span>{wait > 0 ? t('dishStartIn', { minutes: wait }) : t('dishStartNow')}</span>
                )}
              </div>
            </div>
            {canStep && toStart.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onItemStep(toStart, 'start')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--accent)] px-3 text-sm font-semibold text-[var(--accent-fg)] disabled:opacity-60"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {adding ? t('batchAdded') : t('batchStart')}
              </button>
            )}
          </div>
        )
      })}
    </section>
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
  const itemStep = useKitchenItemStep(tenantId, branchId)
  const canManage = usePermission('kitchen.manage')
  const canManageOrders = usePermission('orders.manage')
  const canStep = canManage || canManageOrders
  const [failedId, setFailedId] = useState<string | null>(null)

  // Waiting times and start countdowns tick each 15 s, on the server's clock.
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 15_000)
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

  const timing = !!data?.settings?.timing_enabled
  const batchList = useMemo(
    () => (data?.settings?.batch_alerts_enabled ? data.batches ?? [] : []),
    [data],
  )
  const batches = useMemo(() => new Map(batchList.map((b) => [b.key, b])), [batchList])

  // A dish whose start time came, or a batch that is new or grew (another
  // order added the same dish), beeps once.
  const alerted = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!data) return
    const keys: string[] = []
    if (timing) {
      for (const o of data.orders) {
        if (o.status === 'ready') continue
        for (const it of o.items) {
          if (it.id && !it.started_at && !it.done_at && it.start_by && Date.parse(it.start_by) <= nowMs) keys.push(`due:${it.id}`)
        }
      }
    }
    for (const b of batchList) keys.push(`batch:${b.key}:${b.total_quantity}`)
    if (alerted.current === null) {
      alerted.current = new Set(keys)
      return
    }
    const fresh = keys.filter((k) => !alerted.current!.has(k))
    keys.forEach((k) => alerted.current!.add(k))
    if (fresh.length > 0 && sound) beep()
  }, [data, nowMs, timing, batchList, sound])

  const [busyItems, setBusyItems] = useState<Set<string>>(() => new Set())
  const onItemStep = (itemIds: string[], s: KitchenItemStep) => {
    setFailedId(null)
    setBusyItems((prev) => new Set([...prev, ...itemIds]))
    itemStep.mutate(
      { itemIds, step: s },
      {
        onError: () => setFailedId(itemIds[0]),
        onSettled: () => setBusyItems((prev) => {
          const next = new Set(prev)
          itemIds.forEach((id) => next.delete(id))
          return next
        }),
      },
    )
  }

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
      <KitchenBatches batches={batchList} nowMs={nowMs} canStep={canStep} busyItems={busyItems} onItemStep={onItemStep} />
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
                      timing={timing}
                      batches={batches}
                      busyItems={busyItems}
                      onItemStep={onItemStep}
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
