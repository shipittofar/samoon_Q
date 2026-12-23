'use client'

import { fullAddress } from '@/lib/full-address'
import { use } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { ArrowLeft, MapPin, Phone, Clock, Package, CheckCircle2 } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { OrderTracker } from '@/components/order/OrderTracker'
import { Card } from '@/components/ui'
import { Badge } from '@/components/ui'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { useOrder } from '@/hooks'

import { useMoney } from '@/hooks/use-money'
import { getOrderStatusBadgeVariant, getOrderStatusLabelKey, isTerminalOrderStatus } from '@/lib/order-status'
import type { OrderStatus } from '@/types'
import { useDateTime } from '@/i18n/hooks'
import { branchTimeZone } from '@/lib/datetime'

import { ltr } from '@/utils/bidi'
export default function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const dt = useDateTime()
  const t = useTranslations('orderDetail')
  const tCurrency = useTranslations('currencyDisplay')
  const money = useMoney()
  const tOrder = useTranslations('order')
  const { orderId } = use(params)
  const { data: order, isLoading } = useOrder(orderId)

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--bg)]">
        <Header />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <Skeleton className="h-10 w-48"/>
          <Skeleton className="h-48 rounded-2xl"/>
          <Skeleton className="h-64 rounded-2xl"/>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center">
        <Header />
        <div className="text-center">
          <Package className="h-12 w-12 text-[var(--fg-subtle)] mx-auto mb-4"/>
          <h2 className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)] mb-2">{t('orderNotFound')}</h2>
          <Link href="/dashboard/orders"><Button>{t('myOrders')}</Button></Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Header />
      <div className="pb-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Back */}
          <div className="flex items-center gap-4 mb-8 pt-4">
            <Link href="/dashboard/orders">
              <Button variant="ghost"size="icon-sm"><ArrowLeft className="h-4 w-4"/></Button>
            </Link>
            <div>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)]">{tOrder('orderNumber', { number: ltr(order.order_number) })}</h1>
              <p className="text-sm text-[var(--fg-muted)]">{t('dateAtTime', { date: dt.format(order.created_at, 'date', branchTimeZone(order.time_zone)), time: dt.format(order.created_at, 'time', branchTimeZone(order.time_zone)) })}</p>
            </div>
            <Badge variant={getOrderStatusBadgeVariant(order.status as OrderStatus)} className="ms-auto capitalize text-sm py-1.5 px-3">
              {tOrder(`status.${getOrderStatusLabelKey(order.status)}`)}
            </Badge>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left */}
            <div className="lg:col-span-2 space-y-6">
              {/* Tracker */}
              {order.status !== 'cancelled' && (
                <Card>
                  <h2 className="font-semibold text-[var(--fg)] mb-6 flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[var(--accent-text)]"/> {t('liveTracking')}
                  </h2>
                  <OrderTracker
                    orderId={order.id}
                    initialStatus={order.status}
                    orderType={order.order_type}
                    useMockSimulation={!isTerminalOrderStatus(order)}
                  />
                </Card>
              )}

              {/* Items */}
              <Card>
                <h2 className="font-semibold text-[var(--fg)] mb-4">{t('orderItems')}</h2>
                {order.items && order.items.length > 0 ? (
                  <div className="space-y-4">
                    {order.items.map((item) => (
                      <div key={item.id} className="flex gap-3 items-start">
                        <div className="relative h-14 w-14 rounded-xl overflow-hidden shrink-0">
                          <Image src={item.menu_item.image} alt={item.menu_item.name} fill className="object-cover"sizes="56px"/>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-[var(--fg)] truncate">{item.menu_item.name}</p>
                          {item.extras?.length > 0 && <p className="text-xs text-[var(--fg-muted)]">+{item.extras.map(e => e.name).join(', ')}</p>}
                          <p className="text-sm text-[var(--fg-muted)]">
                            ×{item.quantity}
                            {item.quantity > 1 && item.unit_price && (
                              <span className="ms-2">
                                {t('unitPriceEach', { price: money.formatIn(item.unit_price, order?.currency) })}
                              </span>
                            )}
                          </p>
                          </div>
                        <span className="font-semibold text-[var(--fg)] shrink-0">{money.formatIn(item.total_price, order?.currency)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[var(--fg-muted)]">{t('orderDetailsNotAvailable')}</p>
                )}
              </Card>
            </div>

            {/* Right: Summary */}
            <div className="space-y-4">
              <Card>
                <h2 className="font-semibold text-[var(--fg)] mb-4">{t('orderSummary')}</h2>
                <div className="space-y-2.5 text-sm">
                  <div className="flex justify-between text-[var(--fg-muted)]"><span>{t('subtotal')}</span><span>{money.formatIn(order.subtotal || 0, order?.currency)}</span></div>
                  {order.discount_amount > 0 && <div className="flex justify-between text-[var(--success-text)]"><span>{t('discount')}</span><span>−{money.formatIn(order.discount_amount, order?.currency)}</span></div>}
                  <div className="flex justify-between text-[var(--fg-muted)]"><span>{t('tax')}</span><span>{money.formatIn(order.tax || 0, order?.currency)}</span></div>
                  <div className="flex justify-between text-[var(--fg-muted)]"><span>{t('service')}</span><span>{money.formatIn(order.service_charge || 0, order?.currency)}</span></div>
                  <div className="flex justify-between font-bold text-[var(--fg)] text-base pt-2 border-t border-[var(--border)]">
                    <span>{t('total')}</span><span>{money.formatIn(order.total, order?.currency)}</span>
                  </div>
                  {order.display_currency && order.display_total != null && (
                    <p className="text-xs text-[var(--fg-muted)]">
                      ≈ {money.formatIn(order.display_total, order.display_currency)} · {tCurrency('chargedNote', { currency: order.currency ?? '', amount: money.formatIn(order.total, order.currency) })}
                    </p>
                  )}
                  <Button className="w-full"size="sm"variant="secondary">{t('printReceipt')}</Button>
                </div>
              </Card>

              <Card>
                <h2 className="font-semibold text-[var(--fg)] mb-4">{t('deliveryInfo')}</h2>
                <div className="space-y-3 text-sm">
                  <div className="flex items-start gap-2 text-[var(--fg-muted)]">
                    <Package className="h-4 w-4 mt-0.5 shrink-0 text-[var(--accent-text)]"/>
                    <span className="capitalize">{order.order_type?.replace('_', ' ')}</span>
                  </div>
                  {order.delivery_address && (
                    <div className="flex items-start gap-2 text-[var(--fg-muted)]">
                      <MapPin className="h-4 w-4 mt-0.5 shrink-0 text-[var(--accent-text)]"/>
                      <span>
                        <bdi>{order.delivery_address.formatted_address
                          ?? fullAddress(order.delivery_address.street, order.delivery_address.city)}</bdi>
                      </span>
                    </div>
                  )}
                  {(order.table_code || order.table_number) && (
                    <div className="flex items-center gap-2 text-[var(--fg-muted)]">
                      <CheckCircle2 className="h-4 w-4 text-[var(--accent-text)]"/>
                      <span>{t('tableNumber', { number: order.table_code || order.table_number! })}</span>
                    </div>
                  )}
                </div>
              </Card>
              <div className="font-semibold text-[var(--fg)] mb-4">
                <Link href="/menu">
                  <Button className="w-full"variant="outline">{t('orderAgain')}</Button>
                </Link>
              </div>
              <Link href="/menu">
                <Button className="w-full"variant="outline">{t('newOrder')}</Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
