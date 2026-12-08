'use client'

/**
 * The loyalty club of the business being visited (/loyalty, and the branch
 * site's /<business>/<branch>/loyalty). With no business in view it lists the
 * customer's clubs instead.
 */
import { useTranslations } from 'next-intl'
import { useTenantStore } from '@/stores'
import { ClubView } from '@/components/loyalty/ClubView'
import { MyClubs } from '@/components/loyalty/MyClubs'

export default function LoyaltyPage() {
  const t = useTranslations('loyalty')
  const tenant = useTenantStore((s) => s.tenant)
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-[var(--fg)]">{tenant?.name ? `${t('title')} · ${tenant.name}` : t('title')}</h1>
        <p className="text-sm text-[var(--fg-muted)]">{t('intro')}</p>
      </header>
      {tenant?.id ? <ClubView tenantId={tenant.id} /> : <MyClubs />}
    </main>
  )
}
