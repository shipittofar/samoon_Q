'use client'

/**
 * Screen 5 — order ahead from a route stop, ready when the customer arrives.
 * A pickup order with a ready time (Order.ready_at), paid at the counter or
 * from the wallet, without leaving the route.
 */
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { Clock, Minus, Plus, Search } from 'lucide-react'
import { useCreateOrder, useExtraGroups, useMenuItems, usePublicBranch } from '@/hooks'
import { getAssignedExtraGroups } from '@/lib/product-detail-utils'
import { useMoney } from '@/hooks/use-money'
import { useAuthStore } from '@/stores'
import { useDayPlanStore } from '@/stores/day-plan-store'
import { getCheckoutOrderTypeOptions, getCheckoutPaymentOptions } from '@/lib/checkout-options'
import { orderCharges } from '@/lib/order-charges'
import { localDay, readyAtFor } from '@/lib/planner/stop-booking'
import { formatClock } from '@/lib/planner/plan'
import { normalizeSearchText } from '@/lib/search-normalize'
import type { ExtraGroup, MenuItem, PaymentMethod } from '@/types'
import { RouteSheet } from './RouteSheet'
import type { SheetStop } from './ReserveSheet'
import { cn } from '@/utils'

/** Payments that finish without leaving the page. */
const IN_PLACE_PAYMENTS = ['cash', 'wallet'] as const
const SEARCH_FROM = 10

/** The size or another choice is a must: this short sheet has no room for it, the menu page does. */
const needsChoice = (item: MenuItem, groups: ExtraGroup[]) =>
  getAssignedExtraGroups(groups, item.extra_group_ids).some((g) => g.required || g.min_selection > 0)

export function OrderSheet({ stop, menuHref, onClose }: { stop: SheetStop; menuHref: string; onClose: () => void }) {
  const t = useTranslations('planner')
  const money = useMoney()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const addBooking = useDayPlanStore((s) => s.addBooking)
  const { data: branch, isLoading: branchLoading } = usePublicBranch(stop.tenantId, stop.branchId)
  const { data: menu, isLoading: menuLoading } = useMenuItems(stop.branchId)
  const { data: groups = [] } = useExtraGroups(stop.branchId)
  const tMoney = useTranslations('orderMoney')
  const { mutate, isPending } = useCreateOrder()
  const [qty, setQty] = useState<Record<string, number>>({})
  const [query, setQuery] = useState('')

  const checkout = branch?.checkout
  const pickupOn = getCheckoutOrderTypeOptions(checkout).some((o) => o.wireType === 'pickup')
  const payments = getCheckoutPaymentOptions(checkout, 'pickup')
    .map((p) => p.wireMethod)
    .filter((m): m is (typeof IN_PLACE_PAYMENTS)[number] => (IN_PLACE_PAYMENTS as readonly string[]).includes(m))
  const [payment, setPayment] = useState<string | null>(null)
  const chosenPayment = payment && payments.includes(payment as never) ? payment : payments[0] ?? null

  const items = useMemo(() => (menu?.results ?? []).filter((i) => i.available !== false), [menu])
  const shown = useMemo(() => {
    const q = normalizeSearchText(query)
    return q ? items.filter((i) => normalizeSearchText(i.name).includes(q)) : items
  }, [items, query])
  // Prices are in the menu items' own currency; the total must use the same one.
  const currency = items[0]?.currency || branch?.currency
  const lines = items.filter((i) => (qty[i.id] ?? 0) > 0)
  const subtotal = lines.reduce((sum, i) => sum + (i.discounted_price ?? i.price) * (qty[i.id] ?? 0), 0)
  const total = subtotal + orderCharges(subtotal, checkout, 'pickup').tax
  const readyAt = readyAtFor(stop.arriveMin)
  const change = (id: string, by: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(20, (q[id] ?? 0) + by)) }))

  const submit = () => {
    if (!chosenPayment || lines.length === 0) return
    mutate(
      {
        branch_id: stop.branchId,
        items: lines.map((i) => ({ menu_item_id: i.id, quantity: qty[i.id]!, extras: [] })),
        order_type: 'pickup',
        payment_method: chosenPayment as PaymentMethod,
        ready_at: readyAt ? readyAt.toISOString() : null,
      },
      {
        onSuccess: (order) => {
          addBooking(stop.taskId, {
            kind: 'order',
            at: readyAt ? formatClock(stop.arriveMin) : '',
            ref: order.order_number ?? '',
            status: order.status ?? 'pending',
            day: localDay(),
            // For the route alerts: a ready order on the route opens this stop.
            id: order.id ? String(order.id) : undefined,
          })
          toast.success(t('orderPlaced'))
          onClose()
        },
        onError: () => toast.error(t('orderFailed')),
      },
    )
  }

  const loading = branchLoading || menuLoading
  return (
    <RouteSheet title={t('orderTitle', { name: stop.tenantName })} subtitle={stop.branchName} onClose={onClose}>
      {!isAuthenticated ? (
        <div className="space-y-3 pb-2">
          <p className="text-sm text-[var(--fg)]">{t('signInToOrder')}</p>
          <Link href="/login?redirect=%2Fplan" className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]">
            {t('signIn')}
          </Link>
        </div>
      ) : loading ? (
        <p className="py-6 text-center text-sm text-[var(--fg-muted)]">…</p>
      ) : !pickupOn || payments.length === 0 ? (
        <div className="space-y-3 pb-2" data-testid="order-elsewhere">
          <p className="text-sm text-[var(--fg)]">{!pickupOn ? t('noPickupHere') : t('noPaymentHere')}</p>
          <Link href={menuHref} className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border)] px-4 text-sm font-medium text-[var(--fg)]">
            {t('openMenu')}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {items.length > SEARCH_FROM && (
            <label className="relative block">
              <span className="sr-only">{t('searchMenu')}</span>
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-subtle)]" aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('searchMenu')} className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] ps-9 pe-3 text-sm" />
            </label>
          )}
          {items.length === 0 ? (
            <p className="text-sm text-[var(--fg-muted)]">{t('menuEmpty')}</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]" data-testid="order-menu">
              {shown.map((i) => (
                <li key={i.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--fg)]">{i.name}</p>
                    <p className="text-xs text-[var(--fg-muted)]">{money.formatIn(i.discounted_price ?? i.price, i.currency || currency)}</p>
                  </div>
                  {needsChoice(i, groups) ? (
                    <Link href={menuHref} className="whitespace-nowrap text-xs font-medium text-[var(--info-text)] hover:underline">
                      {tMoney('chooseInMenu')}
                    </Link>
                  ) : (
                  <div className="flex items-center gap-2">
                    {(qty[i.id] ?? 0) > 0 && (
                      <>
                        <button type="button" onClick={() => change(i.id, -1)} aria-label={t('lessOf', { name: i.name })} className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)]">
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span className="w-5 text-center text-sm font-semibold">{qty[i.id]}</span>
                      </>
                    )}
                    <button type="button" onClick={() => change(i.id, 1)} aria-label={t('moreOf', { name: i.name })} className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)]">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {/* Kept in reach at the bottom of the sheet however long the menu is. */}
          <div className="sticky bottom-0 -mx-5 space-y-3 border-t border-[var(--border)] bg-[var(--card)] px-5 pb-1 pt-3">
          <p className="flex items-center gap-2 rounded-xl bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--fg)]" data-testid="order-ready-at">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            {readyAt ? t('readyAtArrival', { time: formatClock(stop.arriveMin) }) : t('readyAsap')}
          </p>

          {payments.length > 1 && (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('payWith')}>
              {payments.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={chosenPayment === m}
                  onClick={() => setPayment(m)}
                  className={cn(
                    'inline-flex min-h-[40px] items-center rounded-full border px-3 text-sm',
                    chosenPayment === m ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]' : 'border-[var(--border)] text-[var(--fg)]',
                  )}
                >
                  {t(`pay_${m}`)}
                </button>
              ))}
            </div>
          )}
          {payments.length === 1 && <p className="text-xs text-[var(--fg-muted)]">{t(`pay_${chosenPayment}`)}</p>}

          <button
            type="button"
            onClick={submit}
            disabled={lines.length === 0 || isPending}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--accent)] text-base font-semibold text-[var(--accent-fg)] disabled:opacity-50"
          >
            {isPending ? '…' : lines.length ? t('placeOrder', { total: money.formatIn(total, currency) }) : t('pickItems')}
          </button>
          <Link href={menuHref} className="block text-center text-xs text-[var(--fg-muted)] underline-offset-4 hover:underline">
            {t('openMenu')}
          </Link>
          </div>
        </div>
      )}
    </RouteSheet>
  )
}
