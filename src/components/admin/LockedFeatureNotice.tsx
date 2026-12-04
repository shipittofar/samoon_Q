'use client'

/**
 * Shown instead of a parked feature's page (src/config/locked-features.ts):
 * the tool is built but stays locked until its own phase.
 */
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Lock } from 'lucide-react'
import type { LockedFeature } from '@/config/locked-features'

export function LockedFeatureNotice({ feature }: { feature: LockedFeature }) {
  const t = useTranslations('lockedFeatures')
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center" data-testid="locked-feature" data-feature={feature}>
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent-subtle)] text-[var(--accent-text)]">
        <Lock className="h-7 w-7" aria-hidden="true" />
      </div>
      <div className="max-w-md space-y-2">
        <h1 className="text-xl font-semibold text-[var(--fg)]">{t(`${feature}.title`)}</h1>
        <p className="text-sm text-[var(--fg-muted)]">{t(`${feature}.body`)}</p>
      </div>
      <Link href="/console" className="text-sm font-medium text-[var(--accent-text)] hover:underline">
        {t('back')}
      </Link>
    </div>
  )
}
