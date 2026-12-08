'use client'

/**
 * Site footer. What it shows is edited by platform superusers in the console
 * (/console/platform/footer); until they save one, the built-in footer in
 * src/lib/site-footer.ts is shown. Drawing lives in ./footer/SiteFooterView.
 *
 * The homepage and the other pages each get their own display mode
 * (config.display): open, compact (a short strip of links) or collapsed.
 */
import { useMemo } from 'react'
import { usePathname } from 'next/navigation'
import { SiteFooterView } from './footer/SiteFooterView'
import { useSiteFooter } from '@/services/site-footer.service'
import { footerModeFor, withDefaults } from '@/lib/site-footer'

export function Footer() {
  const { data } = useSiteFooter()
  const pathname = usePathname()
  const config = useMemo(() => {
    const merged = withDefaults(data?.footer)
    // Support contact from the server env when the footer has none of its own.
    if (!merged.contact.email && !merged.contact.phone) {
      const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? ''
      const phone = process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? ''
      if (email || phone) return { ...merged, contact: { ...merged.contact, email, phone } }
    }
    return merged
  }, [data?.footer])
  return <SiteFooterView config={config} stats={data?.stats ?? null} mode={footerModeFor(config, pathname)} />
}
