'use client'

import { useQuery } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { useDateTime } from '@/i18n/hooks'
import { adminService } from '@/services/admin.service'
import { formatCurrency } from '@/utils'

/** Cancelled orders whose money still has to go back to the customer: how many,
    how much and since when, with a switch that shows only those. */
export function RefundsDueNotice({ tenantId, branchId, active, onToggle }: {
  tenantId: string
  /** Empty = every branch the person sees. */
  branchId?: string
  active: boolean
  onToggle: () => void
}) {
  const t = useTranslations('orderMoney')
  const dt = useDateTime()
  const { data } = useQuery({
    queryKey: ['orders', 'refunds-due', tenantId, branchId ?? ''],
    queryFn: () => adminService.getRefundsDue(tenantId, branchId),
    enabled: Boolean(tenantId),
    staleTime: 0,
  })
  if (!data || (data.orders === 0 && !active)) return null

  const amount = data.totals.map((x) => formatCurrency(Number(x.amount), x.currency)).join(' + ')
  const mayRefund = data.branches.some((b) => b.can_refund)
  return (
    <div role="status" data-testid="refunds-due" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--warning-subtle)] px-4 py-3 text-sm text-[var(--warning-text)]">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-medium">{data.orders === 0 ? t('refundsDueNone') : t('refundsDueTitle', { count: data.orders, amount })}</p>
          {data.orders > 0 && (
            <p className="text-xs">
              {data.oldest && `${t('refundsDueOldest', { when: dt.relative(data.oldest) })} `}
              {t(mayRefund ? 'refundsDueHow' : 'refundsDueAsk')}
            </p>
          )}
        </div>
      </div>
      <Button size="sm" variant="secondary" aria-pressed={active} onClick={onToggle}>
        {t(active ? 'refundsDueShowAll' : 'refundsDueShow')}
      </Button>
    </div>
  )
}
