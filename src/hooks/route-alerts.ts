'use client'

/**
 * Keeps the server's copy of the day route (for its alerts) in step with the
 * page: sent when the customer starts the route and whenever something on it
 * changes; deleted when they end it or every stop is done. Signed-in
 * customers only. The last copy sent is remembered on the device, so a reload
 * or the way back from the navigation app does not move the planned times.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useAuthStore } from '@/stores'
import { useDayPlanStore, type StopBooking } from '@/stores/day-plan-store'
import type { PlannedStop } from '@/lib/planner/plan'
import { routeAlertPayload, type RouteAlertPayload } from '@/lib/planner/route-alerts'
import { dayRouteService } from '@/services/day-route.service'

const SENT_KEY = 'samoon-route-alerts-sent'
const DEBOUNCE_MS = 1500

function readSent(): string | null {
  try {
    return window.localStorage.getItem(SENT_KEY)
  } catch {
    return null
  }
}

function writeSent(value: string | null): void {
  try {
    if (value == null) window.localStorage.removeItem(SENT_KEY)
    else window.localStorage.setItem(SENT_KEY, value)
  } catch {
    /* private mode: sent again next time, which is harmless */
  }
}

export interface RouteAlertsSyncInput {
  /** False until the page knows today and the places (nothing is decided before). */
  ready: boolean
  moving: boolean
  day: string
  /** The remaining stops, in route order. */
  stops: readonly PlannedStop[]
  bookings: Record<string, StopBooking[]>
  here: string | null
}

export function useRouteAlertsSync({ ready, moving, day, stops, bookings, here }: RouteAlertsSyncInput): void {
  const userId = useAuthStore((s) => (s.isAuthenticated ? s.user?.id ?? 'me' : null))
  const lead = useDayPlanStore((s) => s.alertLead)
  const active = ready && moving && !!day && stops.length > 0

  const built = useMemo(
    () => (active ? routeAlertPayload({ day, lead, stops, bookings, here }) : null),
    [active, day, lead, stops, bookings, here],
  )
  const signature = built && userId ? `${userId}|${built.signature}` : null
  const latest = useRef<RouteAlertPayload | null>(null)
  latest.current = built?.payload ?? null

  useEffect(() => {
    if (!ready || !userId) return
    if (signature) {
      if (readSent() === signature) return
      const id = window.setTimeout(() => {
        const payload = latest.current
        if (!payload) return
        dayRouteService.save(payload).then(() => writeSent(signature), () => {})
      }, DEBOUNCE_MS)
      return () => window.clearTimeout(id)
    }
    // Ended, or every stop done: nothing left to remind about.
    if (readSent()?.startsWith(`${userId}|`)) {
      dayRouteService.end().then(() => writeSent(null), () => {})
    }
  }, [ready, userId, signature])
}
