'use client'

/**
 * Invite friends: my code and link (copy, share, QR), the rules in plain
 * words, what I earned and what is on hold, the friends I invited, and —
 * for a new account — adding the code of whoever invited me.
 */
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { Copy, Gift, QrCode, Send, Share2, Users, Wallet } from 'lucide-react'
import { Badge, Card, Ltr, Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { PaginationControls } from '@/components/ui/PaginationControls'
import { claimErrorKey } from '@/components/referrals/InviteLanding'
import { useMoney } from '@/components/referrals/useMoney'
import { STATUS_BADGE } from '@/components/referrals/status'
import { useDateTime } from '@/i18n/hooks'
import { encodeQrSvg } from '@/lib/qr-svg'
import { deviceId, referralLink } from '@/lib/referral'
import { referralService, type MyReferralSummary, type PublicProgram } from '@/services/referral.service'

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(done)
  } catch {
    toast.error(text)
  }
}

function ShareCard({ code, program }: { code: string; program: PublicProgram }) {
  const t = useTranslations('referrals')
  const money = useMoney()
  const link = referralLink(code)
  const [qr, setQr] = useState<string | null>(null)
  const [showQr, setShowQr] = useState(false)
  const message = Number(program.refereeReward) > 0
    ? t('share.messageGift', { amount: money(program.refereeReward, program.currency), link })
    : t('share.message', { link })

  useEffect(() => {
    if (!showQr || qr) return
    encodeQrSvg(link).then(setQr).catch(() => setQr(''))
  }, [showQr, qr, link])

  const share = async () => {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({ title: t('share.title'), text: message, url: link })
        return
      } catch {
        return // the person closed the sheet
      }
    }
    void copy(message, t('share.copiedMessage'))
  }

  return (
    <Card className="space-y-4">
      <div>
        <p className="text-xs text-[var(--fg-muted)]">{t('share.yourCode')}</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <Ltr className="font-mono text-3xl font-bold tracking-widest text-[var(--fg)]">{code}</Ltr>
          <Button size="sm" variant="secondary" leftIcon={<Copy className="h-4 w-4" />} onClick={() => copy(code, t('share.copiedCode'))}>
            {t('share.copyCode')}
          </Button>
        </div>
      </div>
      <div>
        <p className="text-xs text-[var(--fg-muted)]">{t('share.yourLink')}</p>
        <div className="mt-1 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card-hover)] px-3 py-2">
          <Ltr className="min-w-0 flex-1 truncate text-sm text-[var(--fg)]">{link}</Ltr>
          <button
            type="button"
            className="shrink-0 text-[var(--accent-text)]"
            aria-label={t('share.copyLink')}
            onClick={() => copy(link, t('share.copiedLink'))}
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" leftIcon={<Share2 className="h-4 w-4" />} onClick={share}>
          {t('share.share')}
        </Button>
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          <Button size="sm" variant="secondary" leftIcon={<Send className="h-4 w-4" />}>WhatsApp</Button>
        </a>
        <a
          href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Button size="sm" variant="secondary" leftIcon={<Send className="h-4 w-4" />}>Telegram</Button>
        </a>
        <Button size="sm" variant="ghost" leftIcon={<QrCode className="h-4 w-4" />} onClick={() => setShowQr((v) => !v)}>
          {showQr ? t('share.hideQr') : t('share.qr')}
        </Button>
      </div>
      {showQr && qr && (
        <div className="mx-auto w-48 rounded-xl bg-white p-2" aria-label={t('share.qr')} dangerouslySetInnerHTML={{ __html: qr }} />
      )}
    </Card>
  )
}

function RulesCard({ program }: { program: PublicProgram }) {
  const t = useTranslations('referrals')
  const money = useMoney()
  const dt = useDateTime()
  const locale = useLocale() as 'fa' | 'en' | 'ar'
  const terms = program.terms[locale] || program.terms.fa || program.terms.en || ''
  return (
    <Card padding="sm" className="space-y-2 text-sm">
      <h2 className="font-semibold text-[var(--fg)]">{t('rules.title')}</h2>
      <ul className="list-disc space-y-1 ps-5 text-[var(--fg-muted)]">
        {Number(program.referrerReward) > 0 && <li>{t('rules.you', { amount: money(program.referrerReward, program.currency) })}</li>}
        {Number(program.refereeReward) > 0 && <li>{t('rules.friend', { amount: money(program.refereeReward, program.currency) })}</li>}
        <li>
          {Number(program.minOrderAmount) > 0
            ? t('rules.whenMin', { amount: money(program.minOrderAmount, program.currency), days: program.qualifyDays })
            : t('rules.when', { days: program.qualifyDays })}
          {program.countAppointments ? ` ${t('rules.appointmentsToo')}` : ''}
        </li>
        <li>{program.holdDays > 0 ? t('rules.hold', { days: program.holdDays }) : t('rules.noHold')}</li>
        <li>{t('rules.refund')}</li>
        {program.endsAt && <li>{t('rules.endsAt', { date: dt.format(program.endsAt, 'date') })}</li>}
      </ul>
      {terms && <p className="whitespace-pre-line text-xs text-[var(--fg-muted)]">{terms}</p>}
    </Card>
  )
}

function Stats({ data }: { data: MyReferralSummary }) {
  const t = useTranslations('referrals')
  const money = useMoney()
  const sum = (m: Record<string, string>) =>
    Object.entries(m).filter(([, v]) => Number(v) > 0).map(([c, v]) => money(v, c)).join(' · ') || money(0, data.program?.currency ?? 'IRT')
  const tiles = [
    { icon: Users, label: t('stats.invited'), value: String(data.counts.invited) },
    { icon: Gift, label: t('stats.rewarded'), value: String(data.counts.rewarded) },
    { icon: Wallet, label: t('stats.earned'), value: sum(data.earned) },
    { icon: Wallet, label: t('stats.onHold'), value: sum(data.waiting) },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(({ icon: Icon, label, value }) => (
        <Card key={label} padding="sm">
          <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </div>
          <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--fg)]">{value}</p>
        </Card>
      ))}
    </div>
  )
}

function InvitedBy({ data }: { data: MyReferralSummary }) {
  const t = useTranslations('referrals')
  const money = useMoney()
  const dt = useDateTime()
  const queryClient = useQueryClient()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  if (data.invitedBy) {
    const by = data.invitedBy
    return (
      <Card padding="sm" className="text-sm">
        <p className="text-[var(--fg)]">{t('invitedBy.title', { name: by.name || '—' })}</p>
        <p className="mt-1 text-[var(--fg-muted)]">
          {by.status === 'pending'
            ? t('invitedBy.pending', { amount: money(by.reward, by.currency), date: dt.format(by.deadline, 'date') })
            : t(`status.${by.status}`)}
        </p>
      </Card>
    )
  }
  if (!data.canClaim) return null
  const claim = async () => {
    setBusy(true)
    try {
      const next = await referralService.claim(code, deviceId())
      queryClient.setQueryData(['referrals', 'mine'], next)
      toast.success(t('landing.claimed'))
    } catch (err) {
      toast.error(t(claimErrorKey(err)))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card padding="sm">
      <p className="text-sm font-medium text-[var(--fg)]">{t('claim.title')}</p>
      <p className="mb-2 text-xs text-[var(--fg-muted)]">{t('claim.hint', { days: data.program?.claimDays ?? 7 })}</p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void claim()
        }}
      >
        <Input value={code} dir="ltr" maxLength={20} placeholder="ABC1234" onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <Button type="submit" size="sm" loading={busy} disabled={code.trim().length < 4}>
          {t('claim.add')}
        </Button>
      </form>
    </Card>
  )
}

function Friends() {
  const t = useTranslations('referrals')
  const money = useMoney()
  const dt = useDateTime()
  const [page, setPage] = useState(1)
  const { data } = useQuery({ queryKey: ['referrals', 'friends', page], queryFn: () => referralService.myReferrals(page) })
  if (!data) return <Skeleton className="h-32 w-full rounded-2xl" />
  return (
    <Card padding="sm">
      <h2 className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('friends.title')}</h2>
      {data.results.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--fg-muted)]">{t('friends.empty')}</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {data.results.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-[var(--fg)]">{r.friend}</p>
                <p className="text-xs text-[var(--fg-muted)]">
                  {t('friends.joined', { date: dt.format(r.joinedAt, 'date') })}
                  {r.status === 'pending' && ` · ${t('friends.until', { date: dt.format(r.deadline, 'date') })}`}
                  {r.status === 'qualified' && r.releaseAt && ` · ${t('friends.paidOn', { date: dt.format(r.releaseAt, 'date') })}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {Number(r.reward) > 0 && ['pending', 'qualified', 'rewarded'].includes(r.status) && (
                  <span className="text-xs text-[var(--fg-muted)]">{money(r.reward, r.currency)}</span>
                )}
                <Badge variant={STATUS_BADGE[r.status]}>{t(`status.${r.status}`)}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data.count > data.pageSize && (
        <PaginationControls
          className="mt-3"
          page={data.page}
          pageSize={data.pageSize}
          count={data.count}
          onPageChange={setPage}
          previousLabel={t('friends.previous')}
          nextLabel={t('friends.next')}
        />
      )}
    </Card>
  )
}

export default function DashboardReferralsPage() {
  const t = useTranslations('referrals')
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['referrals', 'mine'], queryFn: referralService.mine })
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-[var(--fg)]">{t('title')}</h1>
        <p className="text-sm text-[var(--fg-muted)]">{t('intro')}</p>
      </header>
      {isLoading && <Skeleton className="h-48 w-full rounded-2xl" />}
      {isError && (
        <Card padding="sm" className="flex items-center justify-between gap-3 text-sm">
          <span className="text-[var(--fg-muted)]">{t('loadFailed')}</span>
          <Button size="sm" variant="secondary" onClick={() => void refetch()}>{t('retry')}</Button>
        </Card>
      )}
      {data && (
        <>
          {!data.program || !data.code ? (
            <Card padding="sm" className="text-sm text-[var(--fg-muted)]">
              {data.code ? t('paused') : t('codeOff')}
            </Card>
          ) : (
            <ShareCard code={data.code} program={data.program} />
          )}
          <Stats data={data} />
          {data.program && <RulesCard program={data.program} />}
          <InvitedBy data={data} />
          <Friends />
        </>
      )}
    </div>
  )
}
