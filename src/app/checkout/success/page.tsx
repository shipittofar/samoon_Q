'use client'

import { useEffect, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { CheckCircle2, CreditCard, Package, ArrowRight, Home, Clock, AlertCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Skeleton, Ltr } from '@/components/ui'
import { TicketCard } from '@/components/ui/TicketCard'
import { useMoney } from '@/hooks/use-money'
import { OrderTracker } from '@/components/order/OrderTracker'
import { useOrder } from '@/hooks'
import { resolveOrderBranchMenuUrl } from '@/utils/navigation-intelligence'
import { isTerminalOrderStatus, resolveOrderStatus } from '@/lib/order-status'
import confetti from 'canvas-confetti'

function SuccessLoading() {
  const tCommon = useTranslations('common')

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
      <div className="ticket max-w-3xl" aria-busy="true">
        <div className="ticket-stub bg-[var(--card-hover)]">
          <Skeleton className="h-16 w-16 rounded-full"/>
          <Skeleton className="h-7 w-40"/>
          <Skeleton className="h-4 w-48"/>
        </div>
        <div className="ticket-receipt">
          <Skeleton className="h-16 w-full rounded-2xl"/>
          <Skeleton className="h-32 w-full rounded-2xl"/>
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-10 w-full rounded-xl"/>
            <Skeleton className="h-10 w-full rounded-xl"/>
          </div>
          <p className="text-center text-sm text-[var(--fg-muted)]">{tCommon('loading')}</p>
        </div>
      </div>
    </div>
  )
}

function SuccessError({
  onRetry,
  message,
}: {
  onRetry?: () => void
  message: string
}) {
  const tCommon = useTranslations('common')

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
      <div
        className="max-w-lg w-full bg-[var(--card)] rounded-3xl border border-[var(--border)] shadow-2xl p-8 text-center"
        role="alert"
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--danger-subtle)] text-[var(--danger-text)] mx-auto mb-4">
          <AlertCircle className="h-8 w-8"/>
        </div>
        <h2 className="font-[var(--font-display)] text-xl font-bold text-[var(--fg)] mb-2">
          {message}
        </h2>
        {onRetry && (
          <Button
            variant="secondary"
            className="mt-4"
            onClick={onRetry}
            leftIcon={<RefreshCw className="h-4 w-4"/>}
          >
            {tCommon('retry')}
          </Button>
        )}
        <Link href="/discover"className="mt-4 inline-block text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]">
          {tCommon('back')}
        </Link>
      </div>
    </div>
  )
}

function SuccessContent() {
  const t = useTranslations('checkoutResult')
  const tOrderDetail = useTranslations('orderDetail')
  const tCheckout = useTranslations('checkout')
  const money = useMoney()
  const params = useSearchParams()
  const orderId = params.get('orderId') || ''
  const { data: order, isLoading, isError, refetch } = useOrder(orderId)

  useEffect(() => {
    if (!order) return
    const fire = () => {
      confetti({
        particleCount: 120,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#f97316', '#fb923c', '#fdba74', '#fff7ed'],
      })
    }
    const timer = setTimeout(fire, 300)
    return () => clearTimeout(timer)
  }, [order])

  if (!orderId) {
    return (
      <SuccessError message={tOrderDetail('orderNotFound')} />
    )
  }

  if (isLoading) {
    return <SuccessLoading />
  }

  if (isError || !order) {
    return (
      <SuccessError
        message={tOrderDetail('orderNotFound')}
        onRetry={() => refetch()}
      />
    )
  }

  const menuHref = resolveOrderBranchMenuUrl(order)
  const resolvedStatus = resolveOrderStatus(order.status, order.order_type)
  const trackerActive = !isTerminalOrderStatus(order) && resolvedStatus !== 'cancelled'

  const typeKey = { delivery: 'delivery', pickup: 'pickup', dine_in: 'dineIn' }[order.order_type]
  const rows = [
    ...(typeKey ? [{ icon: Package, label: tCheckout('orderType'), value: tCheckout(typeKey) }] : []),
    ...(order.payment_method ? [{ icon: CreditCard, label: tCheckout('paymentMethod'), value: tCheckout(order.payment_method) }] : []),
  ]

  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
      <TicketCard
        className="max-w-3xl"
        tone="success"
        icon={CheckCircle2}
        title={t('orderConfirmed')}
        description={t('orderConfirmedDesc')}
        code={{ label: t('orderNumberLabel'), value: <Ltr>{order.order_number}</Ltr> }}
        rows={rows}
        actions={
          <>
            <div className="grid grid-cols-2 gap-3">
              <Link href={`/order/${order.id}`}>
                <Button variant="secondary"className="w-full"leftIcon={<Package className="h-4 w-4"/>}>
                  {t('trackOrder')}
                </Button>
              </Link>
              <Link href={menuHref}>
                <Button className="w-full"rightIcon={<ArrowRight className="h-4 w-4 flip-rtl"/>}>
                  {t('orderMore')}
                </Button>
              </Link>
            </div>
            <Link
              href="/discover"
              className="flex items-center justify-center gap-1.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors"
            >
              <Home className="h-3.5 w-3.5"/> {t('backToHome')}
            </Link>
          </>
        }
      >
        {order.items?.length > 0 && (
          <div className="text-sm">
            <p className="mb-1 text-xs font-semibold text-[var(--fg-muted)]">{tOrderDetail('orderItems')}</p>
            <ul>
              {order.items.map((item) => (
                <li key={item.id} className="ticket-line">
                  <span className="min-w-0 text-[var(--fg)]"><span className="text-[var(--fg-muted)]">{item.quantity}×</span> {item.name}</span>
                  <span className="shrink-0 text-[var(--fg)]">{money.formatIn(item.total_price, order.currency)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-1 flex items-baseline justify-between gap-4 border-t-2 border-dashed border-[var(--border)] pt-3 font-bold text-[var(--fg)]">
              <span>{tOrderDetail('total')}</span>
              <span className="text-base">{money.formatIn(order.total, order.currency)}</span>
            </div>
          </div>
        )}

        {resolvedStatus !== 'cancelled' && (
          <div>
            <h2 className="font-semibold text-[var(--fg)] mb-4 flex items-center gap-2">
              <Clock className="h-4 w-4 text-[var(--accent-text)]"/> {t('liveOrderTracking')}
            </h2>
            <OrderTracker
              orderId={order.id}
              initialStatus={resolvedStatus}
              orderType={order.order_type}
              initialEstimatedTime={order.estimated_time}
              useMockSimulation={trackerActive}
            />
          </div>
        )}
      </TicketCard>
    </div>
  )
}

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={<SuccessLoading />}>
      <SuccessContent />
    </Suspense>
  )
}
