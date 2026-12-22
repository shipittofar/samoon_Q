import type { Metadata } from 'next'
import { InviteLanding } from '@/components/referrals/InviteLanding'

// Personal invite links are not for search engines.
export const metadata: Metadata = { robots: { index: false, follow: false } }

export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return <InviteLanding code={decodeURIComponent(code)} />
}
