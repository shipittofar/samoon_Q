'use client'

/**
 * A short invitation to the business's loyalty club on its public branch
 * page: the earning rate for guests, the customer's own points once signed in.
 * Shown only while the club is running (and the loyalty module is on).
 */
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { ChevronRight, Gift } from 'lucide-react'
import { useClub } from '@/hooks/loyalty'
import { useAuthStore, useBranchStore, useTenantStore } from '@/stores'
import { formatMoney } from '@/lib/currency'
import { TierBadge } from './ClubView'

export function ClubBanner({ tenantId, href }: { tenantId: string; href: string }) {
  const t = useTranslations('loyalty')
  const locale = useLocale()
  const moduleOff = useTenantStore((s) => s.featureFlags['loyalty.enabled'] === false)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const authLoading = useAuthStore((s) => s.isLoading)
  const branchCurrency = useBranchStore((s) => s.activeBranch?.currency)
  // Wait for sign-in to settle, so a member is not shown the guest line first.
  const { data: club } = useClub(tenantId, !moduleOff && !authLoading)
  if (moduleOff || !club?.enabled) return null

  const currency = [branchCurrency, 'IRT', ...Object.keys(club.rates)].find((c) => c && club.rates[c])
  const line = isAuthenticated
    ? t('banner.yourPoints', { count: club.points })
    : currency
      ? t('earnRate', { amount: formatMoney(club.rates[currency], currency, locale) })
      : t('intro')

  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 transition-colors hover:bg-[var(--card-hover)]"
      data-testid="club-banner"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--accent-subtle)]">
        <Gift className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-[var(--fg)]">
          {t('title')}
          {isAuthenticated && club.points > 0 && <TierBadge tier={club.tier} />}
        </span>
        <span className="block text-sm text-[var(--fg-muted)]">{line}</span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5 text-sm font-medium text-[var(--accent-text)]">
        {isAuthenticated ? t('banner.open') : t('banner.join')}
        <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </span>
    </Link>
  )
}
