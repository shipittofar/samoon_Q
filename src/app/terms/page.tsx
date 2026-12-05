import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { getLocalizedPageMetadata } from '@/lib/seo'
import { LegalPage } from '@/components/legal/LegalPage'

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://www.samoon.com'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  return getLocalizedPageMetadata({ locale, path: '/terms', namespaceKey: 'terms', baseUrl: BASE_URL })
}

export default function TermsPage() {
  return <LegalPage doc="terms" />
}
