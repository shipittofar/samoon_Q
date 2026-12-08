'use client'

/** My loyalty clubs: points and tier at each business, open one to spend points. */
import { useTranslations } from 'next-intl'
import { MyClubs } from '@/components/loyalty/MyClubs'

export default function DashboardLoyaltyPage() {
  const t = useTranslations('loyalty')
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-[var(--fg)]">{t('myClubsTitle')}</h1>
        <p className="text-sm text-[var(--fg-muted)]">{t('myClubsIntro')}</p>
      </header>
      <MyClubs />
    </div>
  )
}
