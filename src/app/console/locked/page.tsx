'use client'

/**
 * Where the middleware sends console pages of a parked feature
 * (src/config/locked-features.ts): the "coming in a later phase" notice.
 */
import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { LockedFeatureNotice } from '@/components/admin/LockedFeatureNotice'
import { LOCKED_FEATURES, lockedFeatureFor, type LockedFeature } from '@/config/locked-features'

function LockedNotice() {
  // A rewrite keeps the address the user opened, so read the feature from it.
  const fromPath = lockedFeatureFor(usePathname())
  const param = useSearchParams().get('feature') ?? ''
  const feature: LockedFeature = fromPath ?? (param in LOCKED_FEATURES ? (param as LockedFeature) : 'websiteBuilder')
  return <LockedFeatureNotice feature={feature} />
}

export default function LockedFeaturePage() {
  return (
    <Suspense fallback={null}>
      <LockedNotice />
    </Suspense>
  )
}
