'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { usePublicLinkLabel } from '@/hooks/verticals'
import { Facebook, Instagram, MapPin, Twitter, Youtube, type LucideIcon } from 'lucide-react'
import { fullAddress } from '@/lib/full-address'
import { socialHref, type SocialNetwork } from '@/lib/prefixed-input'
import type { MarketplaceMeta } from '@/types/marketplace'
import { useTenantStore } from '@/stores'
import { usePublicBranches } from '@/hooks'
import { buildFooterLinks } from '@/utils'
import { pickReservationBranch } from '@/lib/reservation-rule'
import { PhoneLink, EmailLink, WebsiteLink } from '@/components/ui'

const SOCIALS: { key: SocialNetwork; icon: LucideIcon; label: string }[] = [
  { key: 'instagram', icon: Instagram, label: 'instagram' },
  { key: 'twitter', icon: Twitter, label: 'twitterX' },
  { key: 'facebook', icon: Facebook, label: 'facebook' },
  { key: 'youtube', icon: Youtube, label: 'youtube' },
]

interface TenantFooterProps {
  tenantName: string
  tenantSlug: string
  meta: MarketplaceMeta
}

export function TenantFooter({ tenantName, tenantSlug, meta }: TenantFooterProps) {
  const t = useTranslations('tenantFooter')
  const publicLinkLabel = usePublicLinkLabel()
  const featureFlags = useTenantStore((s) => s.featureFlags)
  const tenantId = useTenantStore((s) => s.tenant?.id ?? '')
  const { data: publicBranches = [] } = usePublicBranches(tenantId)
  const primaryBranch =
    publicBranches.find((b) => b.slug === meta.primaryBranchSlug) ?? publicBranches[0]
  const reservationBranch = pickReservationBranch(
    publicBranches.filter((b) => b.marketplaceVisible !== false),
    primaryBranch?.slug,
  )
  const quickLinks = buildFooterLinks({
    tenantSlug,
    featureFlags,
    // Listing metadata may not carry primaryBranchSlug; fall back to the
    // first public branch so Menu / Reservations links still appear.
    meta: { ...meta, primaryBranchSlug: meta.primaryBranchSlug ?? primaryBranch?.slug },
    branch: primaryBranch
      ? {
          orderingEnabled: primaryBranch.checkout?.orderingEnabled,
          reservationsEnabled: !!reservationBranch,
        }
      : undefined,
    reservationBranchSlug: reservationBranch?.slug,
  })

  const year = new Date().getFullYear()

  const socials = SOCIALS.flatMap((item) => {
    const href = socialHref(item.key, meta.socialLinks?.[item.key])
    return href ? [{ ...item, href }] : []
  })
  const address = fullAddress(meta.address, meta.city)
  const hasContact = address || meta.phone_number || meta.email || meta.website

  return (
    <footer className="bg-[var(--bg-secondary)] border-t border-[var(--border)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand */}
          <div className="lg:col-span-2">
            <Link href={`/${tenantSlug}`} className="flex items-center gap-2 mb-3">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[var(--accent)] to-[var(--accent-active)] flex items-center justify-center shadow">
                <span className="text-white text-sm font-bold">
                  {tenantName.charAt(0).toUpperCase()}
                </span>
              </div>
              <span className="font-[var(--font-display)] text-lg font-bold text-[var(--fg)]">
                {tenantName}
              </span>
            </Link>

            {meta.tagline && (
              <p className="text-sm text-[var(--fg-muted)] mb-3 italic">{meta.tagline}</p>
            )}
            {meta.description && (
              <p className="text-sm text-[var(--fg-muted)] leading-relaxed mb-4 max-w-xs">
                {meta.description}
              </p>
            )}

            {/* Social links */}
            {socials.length > 0 && (
              <div className="flex items-center gap-2">
                {socials.map(({ key, icon: Icon, label, href }) => (
                  <a
                    key={key}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t(label)}
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--accent-text)] hover:bg-[var(--card-hover)] transition-all"
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Quick links — feature-flag-aware, branch-aware via buildFooterLinks() */}
          <div>
            <h4 className="text-sm font-semibold text-[var(--fg)] mb-4">{t('quickLinks')}</h4>
            <ul className="space-y-3 text-sm text-[var(--fg-muted)]">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="hover:text-[var(--accent-text)] transition-colors">
                    {publicLinkLabel(link.label)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          {hasContact && (
            <div>
              <h4 className="text-sm font-semibold text-[var(--fg)] mb-4">{t('contact')}</h4>
              <ul className="space-y-3">
                {address && (
                  <li className="flex items-start gap-2 text-sm text-[var(--fg-muted)]">
                    <MapPin className="h-4 w-4 text-[var(--accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
                    <bdi>{address}</bdi>
                  </li>
                )}
                {meta.phone_number && (
                  <li>
                    <PhoneLink value={meta.phone_number} iconClassName="h-4 w-4 text-[var(--accent-text)]" className="gap-2 min-h-[24px] py-1 text-sm text-[var(--fg-muted)] hover:text-[var(--accent-text)] transition-colors" />
                  </li>
                )}
                {meta.email && (
                  <li>
                    <EmailLink value={meta.email} iconClassName="h-4 w-4 text-[var(--accent-text)]" className="gap-2 min-h-[24px] py-1 text-sm text-[var(--fg-muted)] hover:text-[var(--accent-text)] transition-colors" />
                  </li>
                )}
                {meta.website && (
                  <li>
                    <WebsiteLink value={meta.website} iconClassName="h-4 w-4 text-[var(--accent-text)]" className="gap-2 min-h-[24px] py-1 text-sm text-[var(--fg-muted)] hover:text-[var(--accent-text)] transition-colors" />
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        {/* Bottom bar */}
        <div className="py-5 border-t border-[var(--border)] flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-[var(--fg-subtle)]">
            {t('copyright', { year, name: tenantName })}
          </p>
          <p className="text-xs text-[var(--fg-subtle)]">
            {t('poweredBy')}{' '}
            <Link href="/"className="hover:text-[var(--accent-text)] transition-colors">
              {t('samoonPlatform')}
            </Link>
          </p>
        </div>
      </div>
    </footer>
  )
}
