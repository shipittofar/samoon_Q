'use client'

/**
 * Screen 10: the end of the day. What the customer did, the orders and
 * tables they booked on the way, a review for each place without leaving
 * the page, and saving the route to do again.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import { Bookmark, CheckCircle2, Gift, PartyPopper, Star } from 'lucide-react'
import { useAuthStore } from '@/stores'
import type { StopBooking } from '@/stores/day-plan-store'
import { WriteReviewForm } from '@/components/reviews/WriteReviewForm'
import { useMyClubs } from '@/hooks/loyalty'
import { formatClock } from '@/lib/planner/plan'
import { RouteSheet } from './RouteSheet'
import { ltr } from '@/utils/bidi'

export interface SummaryRow {
  taskId: string
  label: string
  branchName?: string
  tenantId?: string
  branchId?: string
  emoji?: string
  bookings: StopBooking[]
  /** ISO time the stop was done. */
  doneAt?: string
}

const clockOf = (iso?: string) => {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : formatClock(d.getHours() * 60 + d.getMinutes())
}

/** When the day's points count from: the route's start, else midnight (the server looks back two days at most). */
function pointsSince(startedAt?: string): string {
  const start = startedAt ? new Date(startedAt) : null
  if (start && !Number.isNaN(start.getTime()) && Date.now() - start.getTime() < 2 * 86_400_000) return start.toISOString()
  const midnight = new Date()
  midnight.setHours(0, 0, 0, 0)
  return midnight.toISOString()
}

/** Club points earned on the way (the server adds them when an order or appointment is done). */
function DayPoints({ startedAt }: { startedAt?: string }) {
  const t = useTranslations('planner')
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [since] = useState(() => pointsSince(startedAt))
  const { data } = useMyClubs(isAuthenticated, since)
  const earned = (data ?? []).filter((c) => (c.earned_since ?? 0) > 0)
  if (earned.length === 0) return null
  return (
    <section className="space-y-2 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-subtle)] p-4" data-testid="summary-points">
      <p className="flex items-center gap-2 font-semibold text-[var(--fg)]">
        <Gift className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        {t('summaryPointsTitle')}
      </p>
      <ul className="space-y-1">
        {earned.map((c) => (
          <li key={c.tenant_id} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="text-[var(--fg)]">{c.business_name}</span>
            <span>
              <span className="font-semibold text-[var(--accent-text)]">{t('summaryPointsEarned', { count: c.earned_since ?? 0 })}</span>
              <span className="ms-2 text-xs text-[var(--fg-muted)]">{t('summaryPointsBalance', { count: c.points })}</span>
            </span>
          </li>
        ))}
      </ul>
      <Link href="/dashboard/loyalty" className="inline-block text-sm font-medium text-[var(--accent-text)] underline-offset-4 hover:underline">
        {t('summaryPointsLink')}
      </Link>
    </section>
  )
}

export function DaySummary({ rows, startedAt, onSave, onFinish }: { rows: SummaryRow[]; startedAt?: string; onSave: () => void; onFinish: () => void }) {
  const t = useTranslations('planner')
  const dt = useDateTime()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [reviewing, setReviewing] = useState<SummaryRow | null>(null)
  const [reviewed, setReviewed] = useState<Set<string>>(new Set())
  const [saved, setSaved] = useState(false)

  const from = clockOf(startedAt)
  const to = clockOf(rows.map((r) => r.doneAt).filter(Boolean).sort().at(-1))
  const orders = rows.reduce((n, r) => n + r.bookings.filter((b) => b.kind === 'order').length, 0)
  const tables = rows.reduce((n, r) => n + r.bookings.filter((b) => b.kind === 'reservation').length, 0)
  const appointments = rows.reduce((n, r) => n + r.bookings.filter((b) => b.kind === 'appointment').length, 0)

  return (
    <div className="space-y-4" data-testid="day-summary">
      <div className="space-y-1 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-5 text-center">
        <PartyPopper className="mx-auto h-8 w-8 text-[var(--accent-text)]" aria-hidden="true" />
        <p className="text-lg font-semibold text-[var(--fg)]">{t('summaryTitle', { count: rows.length })}</p>
        {from && to && <p className="text-sm text-[var(--fg-muted)]">{t('timeRange', { start: from, end: to })}</p>}
        {(orders > 0 || tables > 0 || appointments > 0) && (
          <p className="text-sm text-[var(--fg-muted)]" data-testid="summary-counts">
            {[
              orders > 0 && t('summaryOrders', { count: orders }),
              tables > 0 && t('summaryTables', { count: tables }),
              appointments > 0 && t('summaryAppointments', { count: appointments }),
            ].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>

      <DayPoints startedAt={startedAt} />

      <ol className="space-y-2">
        {rows.map((r) => (
          <li key={r.taskId} className="space-y-2 rounded-2xl border border-[var(--border)] p-3" data-testid="summary-row">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success-text)]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-[var(--fg)]">
                  {r.emoji} {r.label}
                  {r.branchName && <span className="font-normal text-[var(--fg-muted)]"> · {r.branchName}</span>}
                </p>
                {r.bookings.length > 0 && (
                  <p className="text-xs text-[var(--fg-muted)]">
                    {r.bookings.map((b) => (b.kind === 'order' ? t('summaryOrder', { ref: ltr(b.ref) }) : b.kind === 'appointment' ? t('summaryAppointment', { time: dt.clock(b.at) }) : t('summaryTable', { time: dt.clock(b.at) }))).join(' · ')}
                  </p>
                )}
              </div>
              {clockOf(r.doneAt) && <span className="text-xs text-[var(--fg-subtle)]">{clockOf(r.doneAt)}</span>}
            </div>
            {r.tenantId && (
              reviewed.has(r.taskId) ? (
                <p className="text-sm text-[var(--success-text)]">{t('summaryThanks')}</p>
              ) : isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => setReviewing(r)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--card-hover)]"
                >
                  <Star className="h-4 w-4" aria-hidden="true" />
                  {t('summaryReview', { name: r.label })}
                </button>
              ) : null
            )}
          </li>
        ))}
      </ol>
      {!isAuthenticated && rows.some((r) => r.tenantId) && (
        <p className="text-sm text-[var(--fg-muted)]">
          <Link href="/login?redirect=%2Fplan" className="text-[var(--accent-text)] underline-offset-4 hover:underline">{t('signIn')}</Link> {t('summarySignInToReview')}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saved}
          onClick={() => {
            onSave()
            setSaved(true)
          }}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] px-4 text-sm font-medium text-[var(--fg)] disabled:opacity-60"
        >
          <Bookmark className="h-4 w-4" aria-hidden="true" />
          {saved ? t('routeSaved') : t('saveRoute')}
        </button>
        <button type="button" onClick={onFinish} className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]">
          {t('moveEndRoute')}
        </button>
      </div>

      {reviewing?.tenantId && (
        <RouteSheet title={t('summaryReview', { name: reviewing.label })} subtitle={reviewing.branchName} onClose={() => setReviewing(null)}>
          <WriteReviewForm
            tenantId={reviewing.tenantId}
            branchId={reviewing.branchId}
            onDone={() => {
              setReviewed((s) => new Set(s).add(reviewing.taskId))
              setReviewing(null)
            }}
            onCancel={() => setReviewing(null)}
          />
        </RouteSheet>
      )}
    </div>
  )
}
