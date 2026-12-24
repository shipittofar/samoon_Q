'use client'

import { use, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  ArrowLeft,
  User,
  MapPin,
  CreditCard,
  Hash,
  XCircle,
  Clock,
  Plus,
  Banknote,
} from 'lucide-react'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { Badge, Ltr, PhoneLink, EmailLink } from '@/components/ui'
import { formatCurrency } from '@/utils'
import { useConsoleOrder, usePermission } from '@/hooks'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { staffOrderService } from '@/services/staff-order.service'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { OrderMoneySection } from '@/components/admin/orders/OrderMoneySection'
import { adminService } from '@/services/admin.service'
import { getOrderStatusMeta } from '@/lib/order-status'
import type { OrderStatusHistory, OrderType, PaymentMethod, PaymentStatus } from '@/types'
import { useDateTime } from '@/i18n/hooks'
import { branchTimeZone } from '@/lib/datetime'

import { ltr } from '@/utils/bidi'
const ORDER_TYPE_KEY: Record<OrderType, string> = { delivery: 'delivery', pickup: 'pickup', dine_in: 'dineIn' }
const PAYMENT_METHOD_KEY: Record<PaymentMethod, string> = { card: 'card', cash: 'cash', online: 'online', wallet: 'wallet' }
const PAYMENT_STATUS_KEY: Record<PaymentStatus, string> = {
  pending: 'paymentStatusPending',
  paid: 'paymentStatusPaid',
  failed: 'paymentStatusFailed',
  refunded: 'paymentStatusRefunded',
}

function TimelineItem({ entry, isLast }: { entry: OrderStatusHistory; isLast: boolean }) {
  const dt = useDateTime()
  const tOrder = useTranslations('order')
  const meta = getOrderStatusMeta(entry.status)
  const label = tOrder(`status.${meta.labelKey}`)
  const Icon = meta.icon
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className="w-8 h-8 rounded-full bg-[var(--card-hover)] border-2 border-[var(--border-strong)] flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4 text-[var(--fg-muted)]"/>
        </div>
        {!isLast && <div className="w-px flex-1 bg-[var(--border)] my-1"/>}
      </div>
      <div className="pb-4">
        <div className="font-medium text-sm">{label}</div>
        <div className="text-xs text-[var(--fg-muted)]">{dt.format(entry.timestamp)}</div>
        {entry.note && <div className="text-xs text-[var(--fg-muted)] mt-1">{entry.note}</div>}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-[var(--card)] rounded-lg border p-5">
      <h2 className="text-sm font-semibold text-[var(--fg-secondary)] mb-4 uppercase tracking-wide">{title}</h2>
      {children}
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between py-1.5 text-sm border-b last:border-0">
      <span className="text-[var(--fg-muted)]">{label}</span>
      <span className="font-medium text-end">{value}</span>
    </div>
  )
}

function OrderDetailContent({ id }: { id: string }) {
  const dt = useDateTime()
  const t = useTranslations('console')
  const tOrder = useTranslations('order')
  const tCheckout = useTranslations('checkout')
  const tTake = useTranslations('takeOrder')
  const { data: order, isLoading, isError } = useConsoleOrder(id)
  const qc = useQueryClient()
  const canEdit = usePermission('orders.edit')
  const canTakePayment = usePermission('payments.process')
  const mayRefundSomewhere = usePermission('payments.refund')
  // The server knows it for this order's branch; older ones do not say.
  const canRefund = order?.can_refund ?? mayRefundSomewhere
  const canCancel = usePermission('orders.cancel')
  const tMoney = useTranslations('orderMoney')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  const markPaid = useMutation({
    mutationFn: () => staffOrderService.markPaid(id),
    onSuccess: () => {
      setPayError(null)
      void qc.invalidateQueries({ queryKey: ['order'] })
      void qc.invalidateQueries({ queryKey: ['admin-orders'] })
    },
    onError: () => setPayError(tTake('payFailed')),
  })
  const cancel = useMutation({
    mutationFn: () => adminService.updateOrderStatus(id, 'cancelled', order?.tenant_id ?? ''),
    onSuccess: () => {
      setCancelOpen(false)
      void qc.invalidateQueries({ queryKey: ['order'] })
      void qc.invalidateQueries({ queryKey: ['admin-orders'] })
    },
  })

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-[var(--fg-muted)] text-sm">
        {t('loadingOrder')}
      </div>
    )
  }

  if (isError || !order) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-2">
        <XCircle className="w-8 h-8 text-[var(--danger-text)]"/>
        <p className="text-sm text-[var(--fg-muted)]">{t('orderNotFoundOrFailedToLoad')}</p>
        <Link href="/console/orders"className="text-sm text-[var(--info-text)] hover:underline">
          {t('backToOrders')}
        </Link>
      </div>
    )
  }

  const statusMeta = getOrderStatusMeta(order.status)
  const statusLabel = tOrder(`status.${statusMeta.labelKey}`)
  // Same rules as the server: open, unpaid, paid in person.
  const inPerson = order.payment_method === 'cash' || order.payment_method === 'card'
  const isOpen = ['pending', 'accepted', 'confirmed', 'preparing', 'ready'].includes(String(order.status))
  const unpaid = order.payment_status === 'pending'
  const showAddItems = canEdit && inPerson && unpaid && isOpen
  const showMarkPaid = canTakePayment && inPerson && unpaid && order.status !== 'cancelled'
  // Not after it was handed over: then money goes back with a refund.
  const showCancel = canCancel && isOpen
  const addHref = `/console/orders/new?addTo=${order.id}&number=${encodeURIComponent(order.order_number)}${order.table_number != null ? `&table=${order.table_number}` : ''}`

  return (
    <div className="min-h-screen bg-[var(--card-hover)]">
      {/* Header */}
      <div className="bg-[var(--card)] border-b sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link href="/console/orders"className="text-[var(--fg-subtle)] hover:text-[var(--fg)]">
            <ArrowLeft className="w-5 h-5"/>
          </Link>
          <div className="flex items-center gap-3 flex-1">
            <h1 className="text-lg font-semibold">{t('orderNumberHeading', { number: ltr(order.order_number) })}</h1>
            <Badge variant={statusMeta.badge}>{statusLabel}</Badge>
          </div>
          <span className="text-xs text-[var(--fg-subtle)]">{dt.format(order.created_at, 'dateTime', branchTimeZone(order.time_zone))}</span>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
        {(showAddItems || showMarkPaid || showCancel) && (
          <div className="flex gap-2 flex-wrap">
            {showAddItems && (
              <Link href={addHref} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-medium">
                <Plus className="w-4 h-4" aria-hidden="true" />
                {tTake('addItemsButton')}
              </Link>
            )}
            {showMarkPaid && (
              <button
                type="button"
                onClick={() => markPaid.mutate()}
                disabled={markPaid.isPending}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] text-sm font-medium disabled:opacity-60"
              >
                <Banknote className="w-4 h-4" aria-hidden="true" />
                {tTake('markPaidButton')}
              </button>
            )}
            {showCancel && (
              <button
                type="button"
                onClick={() => { cancel.reset(); setCancelOpen(true) }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] text-sm font-medium text-[var(--danger-text)]"
              >
                <XCircle className="w-4 h-4" aria-hidden="true" />
                {tMoney('cancelOrder')}
              </button>
            )}
            {payError && <p role="alert" className="text-sm text-[var(--danger-text)] self-center">{payError}</p>}
          </div>
        )}
        {/* Summary */}
        <Section title={t('orderSummary')}>
          <Row label={t('tableHeaders.order')} value={`#${order.order_number}`} />
          <Row label={t('orderType')} value={<span className="capitalize">{tCheckout(ORDER_TYPE_KEY[order.order_type])}</span>} />
          <Row label={t('breadcrumbs.branches')} value={order.branch?.name ?? (order as { branch_name?: string }).branch_name ?? order.branch_id} />
          {(order.table_code || order.table_number != null) && <Row label={t('table')} value={order.table_code || order.table_number} />}
          {order.guest_name && <Row label={tTake('guestRow')} value={order.guest_name} />}
          {order.taken_by_name && <Row label={tTake('takenByRow')} value={order.taken_by_name} />}
          <Row label={t('created')} value={dt.format(order.created_at, 'dateTime', branchTimeZone(order.time_zone))} />
          <Row label={t('updated')} value={dt.format(order.updated_at, 'dateTime', branchTimeZone(order.time_zone))} />
          {order.estimated_time != null && <Row label={t('estPrepTime')} value={t('minutesShort', { minutes: order.estimated_time })} />}
          {order.ready_at && (
            <Row label={t('readyAt')} value={dt.format(order.ready_at, 'time', branchTimeZone(order.time_zone))} />
          )}
          {order.notes && <Row label={t('notes')} value={order.notes} />}
        </Section>

        {/* Items */}
        <Section title={t('tableHeaders.items')}>
          <div className="space-y-2">
            {order.items.map((item, i) => (
              <div key={i} className="flex justify-between text-sm py-1.5 border-b last:border-0">
                <div>
                  <span className="font-medium">{item.name || item.menu_item?.name || t('item')}</span>
                  <span className="text-[var(--fg-subtle)] ms-2">× {item.quantity}</span>
                  {item.extras.length > 0 && (
                    <div className="text-xs text-[var(--fg-muted)] mt-0.5">
                      {t('orderItemExtras', { extras: item.extras.map((e) => ((e.quantity ?? 1) > 1 ? `${e.name} ×${e.quantity}` : e.name)).join(' · ') })}
                    </div>
                  )}
                  {item.notes && (
                    <div className="text-xs text-[var(--fg-muted)] mt-0.5">{item.notes}</div>
                  )}
                </div>
                <span>{formatCurrency(item.total_price)}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between text-[var(--fg-muted)]">
              <span>{t('subtotal')}</span><span>{formatCurrency(order.subtotal)}</span>
            </div>
            {order.discount_amount > 0 && (
              <div className="flex justify-between text-[var(--success-text)]">
                <span>{t('discount')} {order.discount_code ? `(${order.discount_code})` : ''}</span>
                <span>−{formatCurrency(order.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[var(--fg-muted)]">
              <span>{t('tax')}</span><span>{formatCurrency(order.tax)}</span>
            </div>
            {order.service_charge > 0 && (
              <div className="flex justify-between text-[var(--fg-muted)]">
                <span>{t('serviceCharge')}</span><span>{formatCurrency(order.service_charge)}</span>
              </div>
            )}
            <div className="flex justify-between font-semibold text-base pt-1 border-t">
              <span>{t('tableHeaders.total')}</span><span>{formatCurrency(order.total)}</span>
            </div>
          </div>
        </Section>

        {/* Customer */}
        {order.user && (
          <Section title={t('tableHeaders.customer')}>
            <div className="flex items-start gap-3">
              <User className="w-5 h-5 text-[var(--fg-subtle)] mt-0.5 shrink-0"/>
              <div className="text-sm space-y-0.5">
                <div className="font-medium">{order.user.first_name} {order.user.last_name}</div>
                {order.user.email && <div><EmailLink value={order.user.email} className="text-[var(--fg-muted)]" /></div>}
                {order.user.phone_number && <div><PhoneLink value={order.user.phone_number} className="text-[var(--fg-muted)]" /></div>}
              </div>
            </div>
          </Section>
        )}

        {/* Delivery Address */}
        {order.delivery_address && (
          <Section title={tCheckout('deliveryAddress')}>
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[var(--fg-subtle)] mt-0.5 shrink-0"/>
              <div className="text-sm">
                {order.delivery_address.formatted_address ? (
                  <div><bdi>{order.delivery_address.formatted_address}</bdi></div>
                ) : (
                  <>
                    <div><bdi>{order.delivery_address.street}</bdi></div>
                    <div className="text-[var(--fg-muted)]">
                      {order.delivery_address.city}
                      {order.delivery_address.state ? `, ${order.delivery_address.state}` : ''}
                      {(order.delivery_address.zip ?? order.delivery_address.postal_code) && <> <Ltr>{order.delivery_address.zip ?? order.delivery_address.postal_code}</Ltr></>}
                    </div>
                  </>
                )}
              </div>
            </div>
          </Section>
        )}

        {/* Payment */}
        <Section title={t('payment')}>
          <div className="flex items-center gap-3">
            <CreditCard className="w-5 h-5 text-[var(--fg-subtle)] shrink-0"/>
            <div className="text-sm space-y-0.5">
              <Row label={t('method')} value={tCheckout(PAYMENT_METHOD_KEY[order.payment_method])} />
              <Row label={t('tableHeaders.status')} value={order.payment_status === 'refunded' && inPerson ? tMoney('refundRecorded') : t(PAYMENT_STATUS_KEY[order.payment_status])} />
            </div>
          </div>
          <OrderMoneySection order={order} canTakePayment={canTakePayment} canRefund={canRefund} />
        </Section>

        {/* Timeline */}
        {order.status_history.length > 0 && (
          <Section title={t('statusHistory')}>
            <div className="mt-1">
              {order.status_history.map((entry, i) => (
                <TimelineItem
                  key={i}
                  entry={entry}
                  isLast={i === order.status_history.length - 1}
                />
              ))}
            </div>
          </Section>
        )}

        <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title={tMoney('cancelConfirmTitle')} size="sm">
          <div className="space-y-4">
            {Number(order.paid_amount ?? 0) > 0 && <p className="text-sm text-[var(--fg-muted)]">{tMoney(!canRefund ? 'cancelRefundWaits' : inPerson ? 'cancelRefundNote' : 'walletMovesNow')}</p>}
            {cancel.isError && <p role="alert" className="text-sm text-[var(--danger-text)]">{tMoney('cancelFailed')}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setCancelOpen(false)}>{tMoney('keepOrder')}</Button>
              <Button variant="destructive" onClick={() => cancel.mutate()} disabled={cancel.isPending}>{tMoney('cancelConfirm')}</Button>
            </div>
          </div>
        </Modal>

        {/* Audit link */}
        <div className="text-center">
          <Link
            href={`/console/audit-logs?resource=order&resourceId=${order.id}`}
            className="text-xs text-[var(--info-text)] hover:underline inline-flex items-center gap-1"
          >
            <Hash className="w-3 h-3"/>
            {t('viewAuditLogsForThisOrder')}
          </Link>
        </div>
      </div>
    </div>
  )
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <ErrorBoundary feature="Order Detail">
      <PermissionGuard permission="orders.view"fallback={<AccessDenied />}>
        <OrderDetailContent id={id} />
      </PermissionGuard>
    </ErrorBoundary>
  )
}
