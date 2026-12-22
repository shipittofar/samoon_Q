'use client'

/**
 * /r/CODE: who invites you and what you get. The code is kept in this
 * browser (for the program's attribution days) and sent with the signup.
 * A signed-in visitor may add it to their account if it is not too late.
 */
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { isAxiosError } from 'axios'
import toast from 'react-hot-toast'
import { CheckCircle2, Gift, ShoppingBag, UserPlus, Wallet } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Card, Ltr, Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { useAuthStore } from '@/stores'
import { deviceId, rememberReferral } from '@/lib/referral'
import { referralService } from '@/services/referral.service'
import { useMoney } from './useMoney'

export function claimErrorKey(err: unknown): string {
  const reason = isAxiosError(err) ? (err.response?.data as { reason?: string } | undefined)?.reason : undefined
  const known = ['invalid_code', 'own_code', 'already_referred', 'circular', 'program_off', 'claim_closed']
  return `errors.${reason && known.includes(reason) ? reason : 'generic'}`
}

export function InviteLanding({ code }: { code: string }) {
  const t = useTranslations('referrals')
  const money = useMoney()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [claimed, setClaimed] = useState(false)
  const [busy, setBusy] = useState(false)
  const { data, isLoading, isError } = useQuery({
    queryKey: ['referrals', 'preview', code],
    queryFn: () => referralService.preview(code),
    retry: false,
  })

  useEffect(() => {
    if (data) rememberReferral(data.code, { fromLink: true, days: data.program.attributionDays })
  }, [data])

  const claim = async () => {
    if (!data) return
    setBusy(true)
    try {
      await referralService.claim(data.code, deviceId())
      setClaimed(true)
      toast.success(t('landing.claimed'))
    } catch (err) {
      toast.error(t(claimErrorKey(err)))
    } finally {
      setBusy(false)
    }
  }

  const p = data?.program
  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <Header />
      <main className="mx-auto max-w-xl px-4 py-10">
        {isLoading && <Skeleton className="h-80 w-full rounded-2xl" />}
        {isError && (
          <Card className="text-center">
            <Gift className="mx-auto mb-3 h-10 w-10 text-[var(--fg-subtle)]" aria-hidden="true" />
            <h1 className="text-lg font-semibold text-[var(--fg)]">{t('landing.invalidTitle')}</h1>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">{t('landing.invalidBody')}</p>
            <Link href="/discover" className="mt-5 inline-block">
              <Button variant="secondary">{t('landing.explore')}</Button>
            </Link>
          </Card>
        )}
        {data && p && (
          <Card className="space-y-6">
            <div className="text-center">
              <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent-subtle)] text-[var(--accent-text)]">
                <Gift className="h-8 w-8" aria-hidden="true" />
              </span>
              <h1 className="text-2xl font-bold text-[var(--fg)]">
                {data.referrerName ? t('landing.titleNamed', { name: data.referrerName }) : t('landing.title')}
              </h1>
              {Number(p.refereeReward) > 0 && (
                <p className="mt-2 text-[var(--fg-muted)]">
                  {t('landing.gift', { amount: money(p.refereeReward, p.currency) })}
                </p>
              )}
            </div>

            <ol className="space-y-3">
              {[
                { icon: UserPlus, text: t('steps.join') },
                {
                  icon: ShoppingBag,
                  text: Number(p.minOrderAmount) > 0
                    ? t('steps.orderMin', { amount: money(p.minOrderAmount, p.currency), days: p.qualifyDays })
                    : t('steps.order', { days: p.qualifyDays }),
                },
                {
                  icon: Wallet,
                  text: p.holdDays > 0 ? t('steps.paidAfter', { days: p.holdDays }) : t('steps.paidNow'),
                },
              ].map(({ icon: Icon, text }, i) => (
                <li key={i} className="flex items-start gap-3 text-sm text-[var(--fg)]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--card-hover)] text-[var(--accent-text)]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="pt-1.5">{text}</span>
                </li>
              ))}
            </ol>

            <p className="text-center text-xs text-[var(--fg-muted)]">
              {t('landing.code')} <Ltr className="font-mono font-semibold text-[var(--fg)]">{data.code}</Ltr>
            </p>

            {claimed ? (
              <div className="flex items-center justify-center gap-2 text-sm font-medium text-[var(--success-text)]" role="status">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                {t('landing.claimed')}
              </div>
            ) : isAuthenticated ? (
              <div className="space-y-2 text-center">
                <Button className="w-full" loading={busy} onClick={claim}>
                  {t('landing.addToAccount')}
                </Button>
                <p className="text-xs text-[var(--fg-muted)]">{t('landing.addHint', { days: p.claimDays })}</p>
              </div>
            ) : (
              <div className="space-y-2">
                <Link href="/login" className="block">
                  <Button className="w-full" size="lg">{t('landing.join')}</Button>
                </Link>
                <Link href="/discover" className="block">
                  <Button className="w-full" variant="ghost">{t('landing.explore')}</Button>
                </Link>
              </div>
            )}
          </Card>
        )}
      </main>
    </div>
  )
}
