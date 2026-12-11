'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { deviceTimeZone, TIME_ZONE_COOKIE } from '@/lib/datetime'

/**
 * Saves the device's time zone in a cookie so the server renders dates in
 * it too. When the page was rendered in another zone (first visit, travel,
 * a changed device clock) it re-renders once with the right one.
 */
export function TimeZoneSync({ serverTimeZone }: { serverTimeZone: string }) {
  const router = useRouter()

  useEffect(() => {
    const zone = deviceTimeZone()
    if (!zone) return
    const saved = document.cookie.split('; ').find((c) => c.startsWith(`${TIME_ZONE_COOKIE}=`))?.slice(TIME_ZONE_COOKIE.length + 1)
    if (saved !== encodeURIComponent(zone)) {
      document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(zone)};path=/;max-age=31536000;SameSite=Lax`
    }
    if (zone !== serverTimeZone) router.refresh()
  }, [serverTimeZone, router])

  return null
}
