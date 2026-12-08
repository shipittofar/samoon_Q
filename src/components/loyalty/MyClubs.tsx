'use client'

/** The clubs the signed-in customer belongs to; pick one to open it. */
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronLeft, Heart } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { useMyClubs } from '@/hooks/loyalty'
import { useAuthStore } from '@/stores'
import { ClubView, TierBadge, tierProgressPct } from './ClubView'

export function MyClubs() {
  const t = useTranslations('loyalty')
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const { data, isLoading, isError, refetch } = useMyClubs(isAuthenticated)
  const [open, setOpen] = useState<string | null>(null)

  const chosen = data?.find((c) => c.tenant_id === open)
  if (chosen) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => setOpen(null)}>
          <ChevronLeft className="me-1 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t('back')}
        </Button>
        <ClubView tenantId={chosen.tenant_id} showName />
      </div>
    )
  }
  if (!isAuthenticated) return <ClubView tenantId="" />
  if (isLoading) return <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}</div>
  if (isError) {
    return (
      <div className="space-y-3 rounded-2xl border border-[var(--border)] p-6 text-center">
        <p className="text-[var(--fg-muted)]">{t('loadFailed')}</p>
        <Button variant="secondary" size="sm" onClick={() => void refetch()}>{t('retry')}</Button>
      </div>
    )
  }
  if (!data || data.length === 0) {
    return (
      <div className="space-y-2 rounded-2xl border border-dashed border-[var(--border)] p-10 text-center">
        <Heart className="mx-auto h-8 w-8 text-[var(--fg-subtle)]" aria-hidden="true" />
        <p className="text-[var(--fg-muted)]">{t('noClubs')}</p>
      </div>
    )
  }
  return (
    <ul className="space-y-3">
      {data.map((c) => (
        <li key={c.tenant_id}>
          <button
            type="button"
            onClick={() => setOpen(c.tenant_id)}
            className="w-full space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-start transition-colors hover:bg-[var(--card-hover)]"
            data-testid="my-club"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-[var(--fg)]">{c.business_name}</p>
                <p className="text-2xl font-bold text-[var(--accent-text)]">{t('points', { count: c.points })}</p>
              </div>
              <TierBadge tier={c.tier} />
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--card-hover)]" aria-hidden="true">
              <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${tierProgressPct(c)}%` }} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  )
}
