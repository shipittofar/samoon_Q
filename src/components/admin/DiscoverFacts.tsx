'use client'

import { useTranslations } from 'next-intl'
import { Check, Minus } from 'lucide-react'
import { SettingsCard } from '@/components/admin/tenant-settings-controls'
import type { TenantMarketplaceSettings } from '@/types/marketplace'
import { cn } from '@/utils'

const FLAGS = [
  { key: 'featured', label: 'featured', hint: 'featuredHint' },
  { key: 'popular', label: 'popular', hint: 'popularHint' },
  { key: 'isNew', label: 'isNewLabel', hint: 'newHint' },
] as const

/**
 * What Discover says about the business. The server works it out from the
 * business's data and all its branches; here it is only shown.
 */
export function DiscoverFacts({ listing }: { listing: TenantMarketplaceSettings | undefined }) {
  const t = useTranslations('console')
  const td = useTranslations('console.businessEdit.discover')
  const tPrice = useTranslations('marketplace.priceLevels')
  const tags = listing?.tags ?? []
  const price = listing?.priceLevel
  const box = 'rounded-xl bg-[var(--card-hover)] px-4 py-3'
  return (
    <SettingsCard title={td('title')} hint={td('hint')}>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className={cn(box, 'sm:col-span-2')}>
          <dt className="text-xs text-[var(--fg-muted)]">{td('tags')}</dt>
          <dd className="mt-1.5">
            {tags.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <li key={tag} className="rounded-lg bg-[var(--card)] px-2.5 py-1 text-sm text-[var(--fg)]">{tag}</li>
                ))}
              </ul>
            ) : (
              <span className="text-sm font-medium text-[var(--fg)]">{td('noTags')}</span>
            )}
            <p className="mt-1.5 text-xs text-[var(--fg-muted)]">{td('tagsHint')}</p>
          </dd>
        </div>
        <div className={box}>
          <dt className="text-xs text-[var(--fg-muted)]">{t('priceLevelLabel')}</dt>
          <dd className="mt-1.5">
            <span className="text-sm font-medium text-[var(--fg)]">{price ? tPrice(String(price)) : td('priceNotSet')}</span>
            <p className="mt-1.5 text-xs text-[var(--fg-muted)]">{td('priceHint')}</p>
          </dd>
        </div>
        {FLAGS.map(({ key, label, hint }) => {
          const on = listing?.[key] === true
          const Icon = on ? Check : Minus
          return (
            <div key={key} className={box}>
              <dt className="text-xs text-[var(--fg-muted)]">{t(label)}</dt>
              <dd className="mt-1.5">
                <span className={cn('inline-flex items-center gap-1.5 text-sm font-medium', on ? 'text-[var(--success-text)]' : 'text-[var(--fg)]')}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {td(on ? 'yes' : 'no')}
                </span>
                <p className="mt-1.5 text-xs text-[var(--fg-muted)]">{td(hint)}</p>
              </dd>
            </div>
          )
        })}
      </dl>
    </SettingsCard>
  )
}
