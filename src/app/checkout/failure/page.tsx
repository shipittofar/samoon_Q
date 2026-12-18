'use client'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { XCircle, RefreshCw, ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { TicketCard } from '@/components/ui/TicketCard'

export default function CheckoutFailurePage() {
  const t = useTranslations('checkoutResult')
  return (
    <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center p-4">
      <TicketCard
        className="max-w-3xl"
        tone="danger"
        icon={XCircle}
        title={t('orderFailed')}
        description={t('orderFailedDesc')}
        actions={
          <div className="grid grid-cols-2 gap-3">
            <Link href="/checkout"><Button className="w-full"leftIcon={<RefreshCw className="h-4 w-4"/>}>{t('tryAgain')}</Button></Link>
            <Link href="/menu"><Button variant="secondary"className="w-full"leftIcon={<ArrowLeft className="h-4 w-4 flip-rtl"/>}>{t('backToMenu')}</Button></Link>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-[var(--fg-muted)]">{t('failureBody')}</p>
      </TicketCard>
    </div>
  )
}
