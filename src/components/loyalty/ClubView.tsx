'use client'

/**
 * One business's loyalty club as the signed-in customer sees it: points and
 * tier, open codes to show staff, rewards to spend points on, and history.
 * Points are earned on the server only; this view never adds any.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import toast from 'react-hot-toast'
import { Award, ChevronLeft, ChevronRight, Gift, Ticket } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useClub, useClubTransactions, useGiveBackCode, useRedeemReward } from '@/hooks/loyalty'
import { useAuthStore, useBranchStore } from '@/stores'
import { formatMoney } from '@/lib/currency'
import { refusalCode } from '@/components/appointments/status'
import { tierAllows, type ClubReward, type ClubSummary, type LoyaltyTier, type Redemption } from '@/types/loyalty'
import { cn } from '@/utils'
import { ltr } from '@/utils/bidi'

export const TIER_TONE: Record<LoyaltyTier, string> = {
  bronze: 'bg-[var(--warning-subtle)] text-[var(--warning-text)]',
  silver: 'bg-[var(--card-hover)] text-[var(--fg)]',
  gold: 'bg-[var(--warning-subtle)] text-[var(--rating)]',
  platinum: 'bg-[var(--accent-subtle)] text-[var(--accent-text)]',
}

const REFUSALS = [
  'not_enough_points', 'reward_tier_too_low', 'reward_unavailable', 'reward_not_found',
  'loyalty_disabled', 'redemption_closed', 'redemption_not_found',
]
const PAGE_SIZE = 20

export function useRefusalText() {
  const t = useTranslations('loyalty.refusal')
  return (err: unknown) => {
    const code = refusalCode(err)
    return code && REFUSALS.includes(code) ? t(code) : t('generic')
  }
}

export function TierBadge({ tier, className }: { tier: LoyaltyTier; className?: string }) {
  const t = useTranslations('loyalty.tiers')
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', TIER_TONE[tier], className)}>
      <Award className="h-3.5 w-3.5" aria-hidden="true" />
      {t(tier)}
    </span>
  )
}

/** Share of the way from this tier's threshold to the next one (0–100). */
export function tierProgressPct(club: Pick<ClubSummary, 'tier' | 'next_tier' | 'thresholds' | 'lifetime_points'>): number {
  if (!club.next_tier) return 100
  const from = club.thresholds[club.tier] ?? 0
  const to = club.thresholds[club.next_tier]
  if (!to || to <= from) return 0
  return Math.max(0, Math.min(100, ((club.lifetime_points - from) / (to - from)) * 100))
}

function PointsCard({ club, showName }: { club: ClubSummary; showName: boolean }) {
  const t = useTranslations('loyalty')
  const tTier = useTranslations('loyalty.tiers')
  const locale = useLocale()
  const branchCurrency = useBranchStore((s) => s.activeBranch?.currency)
  const currency = [branchCurrency, 'IRT', ...Object.keys(club.rates)].find((c) => c && club.rates[c])
  const pct = tierProgressPct(club)
  return (
    <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5" data-testid="club-points">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {showName && <p className="text-sm text-[var(--fg-muted)]">{club.business_name}</p>}
          <p className="text-4xl font-bold text-[var(--accent-text)]">{t('points', { count: club.points })}</p>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">{t('lifetimeTotal', { count: club.lifetime_points })}</p>
        </div>
        <TierBadge tier={club.tier} className="text-sm" />
      </div>
      <div className="space-y-1.5">
        <div
          className="h-2 overflow-hidden rounded-full bg-[var(--card-hover)]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
          aria-label={club.next_tier ? t('toNext', { count: club.points_to_next, tier: tTier(club.next_tier) }) : t('topTier')}
        >
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-xs text-[var(--fg-muted)]">
          {club.next_tier ? t('toNext', { count: club.points_to_next, tier: tTier(club.next_tier) }) : t('topTier')}
        </p>
      </div>
      {(currency || club.expiry_months > 0) && (
        <ul className="space-y-1 text-sm text-[var(--fg-muted)]">
          {currency && <li>{t('earnRate', { amount: formatMoney(club.rates[currency], currency, locale) })}</li>}
          {club.expiry_months > 0 && <li>{t('expiryNote', { count: club.expiry_months })}</li>}
        </ul>
      )}
    </section>
  )
}

function OpenCodes({ codes }: { codes: Redemption[] }) {
  const t = useTranslations('loyalty')
  const refusal = useRefusalText()
  const giveBack = useGiveBackCode()
  if (codes.length === 0) return null
  return (
    <section className="space-y-3" aria-labelledby="club-codes">
      <div>
        <h2 id="club-codes" className="text-lg font-semibold text-[var(--fg)]">{t('codesTitle')}</h2>
        <p className="text-sm text-[var(--fg-muted)]">{t('codesHint')}</p>
      </div>
      <ul className="space-y-2">
        {codes.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--accent)] bg-[var(--accent-subtle)] p-4" data-testid="club-code">
            <Ticket className="h-5 w-5 text-[var(--accent-text)]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-2xl font-bold tracking-widest text-[var(--fg)]" dir="ltr">{c.code}</p>
              <p className="text-sm text-[var(--fg-muted)]">{c.reward_name}</p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={giveBack.isPending}
              onClick={() =>
                giveBack.mutate(c.id, {
                  onSuccess: () => toast.success(t('givenBack')),
                  onError: (err) => toast.error(refusal(err)),
                })
              }
            >
              {t('giveBack')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Rewards({ club, tenantId }: { club: ClubSummary; tenantId: string }) {
  const t = useTranslations('loyalty')
  const tTier = useTranslations('loyalty.tiers')
  const refusal = useRefusalText()
  const redeem = useRedeemReward(tenantId)
  const [asking, setAsking] = useState<ClubReward | null>(null)
  const [issued, setIssued] = useState<Redemption | null>(null)
  return (
    <section className="space-y-3" aria-labelledby="club-rewards">
      <h2 id="club-rewards" className="text-lg font-semibold text-[var(--fg)]">{t('rewardsTitle')}</h2>
      {club.rewards.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--fg-muted)]">{t('noRewards')}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {club.rewards.map((r) => {
            const tierOk = tierAllows(club.tier, r.minimum_tier)
            const short = Math.max(0, r.points_cost - club.points)
            return (
              <li key={r.id} className="flex flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4" data-testid="club-reward">
                <div className="flex items-start gap-2">
                  <Gift className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[var(--fg)]">{r.name}</p>
                    {r.description && <p className="text-sm text-[var(--fg-muted)]">{r.description}</p>}
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--fg)]">{t('points', { count: r.points_cost })}</span>
                  {tierOk && short === 0 ? (
                    <Button size="sm" onClick={() => setAsking(r)}>{t('redeem')}</Button>
                  ) : (
                    <span className="text-xs text-[var(--fg-muted)]">
                      {!tierOk && r.minimum_tier ? t('tierTooLow', { tier: tTier(r.minimum_tier) }) : t('needMore', { count: short })}
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <Modal open={asking !== null} onClose={() => setAsking(null)} title={t('redeemTitle')} size="sm">
        {asking && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--fg)]">{t('redeemConfirm', { count: asking.points_cost, name: asking.name })}</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setAsking(null)}>{t('notNow')}</Button>
              <Button
                disabled={redeem.isPending}
                onClick={() =>
                  redeem.mutate(asking.id, {
                    onSuccess: (row) => setIssued(row),
                    onError: (err) => toast.error(refusal(err)),
                    onSettled: () => setAsking(null),
                  })
                }
              >
                {redeem.isPending ? '…' : t('confirmRedeem')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={issued !== null} onClose={() => setIssued(null)} title={t('codeTitle')} size="sm">
        {issued && (
          <div className="space-y-4 text-center">
            <p className="font-mono text-4xl font-bold tracking-[0.3em] text-[var(--fg)]" dir="ltr" data-testid="issued-code">{issued.code}</p>
            <p className="text-sm text-[var(--fg-muted)]">{t('codeBody', { name: issued.reward_name })}</p>
            <Button className="w-full" onClick={() => setIssued(null)}>{t('done')}</Button>
          </div>
        )}
      </Modal>
    </section>
  )
}

function History({ tenantId }: { tenantId: string }) {
  const t = useTranslations('loyalty')
  const dt = useDateTime()
  const format = useFormatter()
  const [page, setPage] = useState(1)
  const { data, isLoading } = useClubTransactions(tenantId, page)
  const rows = data?.results ?? []
  const totalPages = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE_SIZE))
  return (
    <section className="space-y-3" aria-labelledby="club-history">
      <h2 id="club-history" className="text-lg font-semibold text-[var(--fg)]">{t('historyTitle')}</h2>
      {isLoading ? (
        <Skeleton className="h-24 w-full rounded-2xl" />
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--fg-muted)]">{t('noHistory')}</p>
      ) : (
        <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--card)]">
          {rows.map((tx) => (
            <li key={tx.id} className="flex items-center gap-3 px-4 py-3" data-testid="club-tx">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[var(--fg)]">{t(`tx.${tx.type}`)}</p>
                <p className="truncate text-xs text-[var(--fg-muted)]">
                  {[tx.order_number ? t('orderRef', { number: ltr(tx.order_number) }) : '', tx.description, dt.format(tx.created_at, 'date')]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <span
                className={cn('text-sm font-semibold tabular-nums', tx.points >= 0 ? 'text-[var(--success-text)]' : 'text-[var(--danger-text)]')}
                dir="ltr"
              >
                {tx.points > 0 ? '+' : tx.points < 0 ? '−' : ''}
                {format.number(Math.abs(tx.points))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="ghost" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={t('prev')}>
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
          <span className="text-sm text-[var(--fg-muted)]">{format.number(page)} / {format.number(totalPages)}</span>
          <Button variant="ghost" size="icon-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label={t('next')}>
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      )}
    </section>
  )
}

/** The whole club page body for one business. */
export function ClubView({ tenantId, showName = false }: { tenantId: string; showName?: boolean }) {
  const t = useTranslations('loyalty')
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const authLoading = useAuthStore((s) => s.isLoading)
  const { data: club, isLoading, isError, refetch } = useClub(tenantId, isAuthenticated)

  if (authLoading && !isAuthenticated) {
    return <Skeleton className="h-32 w-full rounded-2xl" />
  }
  if (!isAuthenticated) {
    return (
      <div className="space-y-3 rounded-2xl border border-[var(--border)] p-6 text-center">
        <p className="text-[var(--fg-muted)]">{t('signIn')}</p>
        <Link href="/login"><Button size="sm">{t('signInButton')}</Button></Link>
      </div>
    )
  }
  if (isLoading) {
    return <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-32 w-full rounded-2xl" />)}</div>
  }
  if (isError || !club) {
    return (
      <div className="space-y-3 rounded-2xl border border-[var(--border)] p-6 text-center">
        <p className="text-[var(--fg-muted)]">{t('loadFailed')}</p>
        <Button variant="secondary" size="sm" onClick={() => void refetch()}>{t('retry')}</Button>
      </div>
    )
  }
  if (!club.enabled && club.points === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-[var(--border)] p-8 text-center text-[var(--fg-muted)]">
        {t('notRunning', { business: club.business_name })}
      </p>
    )
  }
  return (
    <div className="space-y-8">
      <PointsCard club={club} showName={showName} />
      <OpenCodes codes={club.codes} />
      {club.enabled && <Rewards club={club} tenantId={tenantId} />}
      <History tenantId={tenantId} />
    </div>
  )
}
