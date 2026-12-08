'use client'

/**
 * Small bar at the bottom of public pages while the customer has a day route
 * (screen 2): how many stops, and a way back to it. Hidden on the route page
 * itself, on console, admin and sign-in pages, and while the cart's own
 * floating bar is showing (it sits in the same place).
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Route } from 'lucide-react'
import { useDayPlanStore } from '@/stores/day-plan-store'
import { useCartStore } from '@/stores'

const HIDDEN_PREFIXES = [
  '/plan', '/console', '/platform-admin', '/dashboard', '/business', '/login', '/register',
  '/verify', '/verify-otp', '/forgot-password', '/complete-profile', '/checkout', '/cart',
]

export function routeBarHidden(pathname: string | null | undefined): boolean {
  const path = (pathname ?? '/').split(/[?#]/)[0]!
  return HIDDEN_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))
}

export function RouteBar() {
  const t = useTranslations('planner')
  const pathname = usePathname()
  const count = useDayPlanStore((s) => s.tasks.length)
  const cartCount = useCartStore((s) => s.items.length)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted || count === 0 || cartCount > 0 || routeBarHidden(pathname)) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div
        className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 shadow-lg"
        role="region"
        aria-label={t('routeBarAria')}
        data-testid="route-bar"
      >
        <Route className="h-5 w-5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
        <p className="min-w-0 flex-1 truncate text-sm text-[var(--fg)]">{t('routeBarStops', { count })}</p>
        <Link
          href="/plan"
          className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
        >
          {t('routeBarOpen')}
        </Link>
      </div>
    </div>
  )
}
