'use client'

/**
 * On the move: how early the "time to go" alert comes (5, 10 or 15 minutes
 * before the planned time to set off). The server also says when an order
 * from the route is ready and when the customer may be late for a booking.
 * Alerts need an account, so a guest is offered to sign in instead.
 */
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { BellRing } from 'lucide-react'
import { useAuthStore } from '@/stores'
import { ALERT_LEADS, useDayPlanStore } from '@/stores/day-plan-store'
import { cn } from '@/utils'

export function RouteAlerts() {
  const t = useTranslations('planner')
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const lead = useDayPlanStore((s) => s.alertLead)
  const setLead = useDayPlanStore((s) => s.setAlertLead)

  if (!isAuthenticated) {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-sm text-[var(--fg-muted)]" data-testid="route-alerts-guest">
        <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          <Link href="/login?redirect=%2Fplan" className="text-[var(--accent-text)] underline-offset-4 hover:underline">{t('signIn')}</Link>{' '}
          {t('alertsSignIn')}
        </span>
      </p>
    )
  }

  return (
    <div className="space-y-1.5 rounded-xl border border-[var(--border)] px-3 py-2" data-testid="route-alerts">
      <div className="flex flex-wrap items-center gap-2">
        <span id="route-alerts-lead" className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--fg)]">
          <BellRing className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
          {t('alertsLead')}
        </span>
        <div role="group" aria-labelledby="route-alerts-lead" className="ms-auto flex gap-1">
          {ALERT_LEADS.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={lead === m}
              onClick={() => setLead(m)}
              className={cn(
                'min-h-[36px] rounded-full border px-3 text-xs font-medium',
                lead === m
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border-[var(--border)] text-[var(--fg)] hover:bg-[var(--card-hover)]',
              )}
            >
              {t('alertsMinutes', { minutes: m })}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-[var(--fg-muted)]">{t('alertsHint')}</p>
    </div>
  )
}
