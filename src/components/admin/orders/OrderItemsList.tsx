'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { formatCurrency } from '@/utils'
import type { Order } from '@/types'

/** Every line of an order: quantity, name, extras, notes and price. */
export function OrderItemsList({ order }: { order: Order }) {
  const t = useTranslations('console')
  if (order.items.length === 0) {
    return <p className="text-sm text-[var(--fg-muted)]">{t('noOrderItems')}</p>
  }
  return (
    <div className="max-w-2xl">
      <ul className="divide-y divide-[var(--border)]">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-4 py-2 text-sm">
            <div className="min-w-0">
              <span className="font-semibold text-[var(--fg)]">{item.quantity}×</span>{' '}
              <span className="text-[var(--fg)]">{item.name || item.menu_item?.name || t('item')}</span>
              {item.extras.length > 0 && (
                <div className="text-xs text-[var(--fg-muted)] mt-0.5">
                  {t('orderItemExtras', { extras: item.extras.map((e) => ((e.quantity ?? 1) > 1 ? `${e.name} ×${e.quantity}` : e.name)).join(' · ') })}
                </div>
              )}
              {item.notes && <div className="text-xs text-[var(--warning-text)] mt-0.5">{item.notes}</div>}
            </div>
            <span className="whitespace-nowrap text-[var(--fg-muted)]">{formatCurrency(item.total_price)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between gap-4 text-sm">
        {order.notes ? <span className="text-xs text-[var(--fg-muted)]">{t('notes')}: {order.notes}</span> : <span />}
        <Link href={`/console/orders/${order.id}`} className="text-xs font-medium text-[var(--info-text)] hover:underline whitespace-nowrap">
          {t('openOrderDetails')}
        </Link>
      </div>
    </div>
  )
}
