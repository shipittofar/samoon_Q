'use client'

/**
 * On the booking page, when some times of the day are full: the guest can
 * join the branch's waitlist for one of them. If a table frees up then, the
 * business may book it for them, and they are told. Nothing is booked until
 * then; their place in line shows in their dashboard.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { CheckCircle2, ListPlus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useJoinWaitlist } from '@/hooks/waitlist'
import { useDateTime } from '@/i18n/hooks'
import type { DaySlot } from '@/lib/reservation-slots'
import { apiErrorMessage } from '@/services/superadmin.service'
import type { MyWaitlistEntry } from '@/services/waitlist.service'
import { cn } from '@/utils'

export interface WaitlistContact {
  name: string
  phone: string
  notes?: string
}

export function WaitlistOffer({ branchId, date, guests, slots, signedIn, getContact }: {
  branchId: string
  date: string
  guests: number
  slots: DaySlot[]
  signedIn: boolean
  /** The form's name and phone once they are valid; null shows the form's own errors. */
  getContact: () => Promise<WaitlistContact | null>
}) {
  const t = useTranslations('reservation.waitlist')
  const dt = useDateTime()
  const join = useJoinWaitlist()
  const full = slots.filter((s) => s.status === 'full').map((s) => s.time)
  const [open, setOpen] = useState(false)
  const [time, setTime] = useState<string | null>(null)
  const [joined, setJoined] = useState<MyWaitlistEntry | null>(null)
  const chosen = time && full.includes(time) ? time : null

  if (joined) {
    return (
      <div role="status" className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--success)] bg-[var(--success-subtle)] p-3 text-sm" data-testid="waitlist-joined">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success-text)]" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium text-[var(--fg)]">
            {t('joined', { time: dt.clock(joined.wanted_time), place: joined.position })}
          </p>
          <p className="text-[var(--fg-secondary)]">{t('joinedHint')}</p>
          <Link href="/dashboard/reservations" className="font-medium text-[var(--accent-text)] hover:underline">
            {t('seeMine')}
          </Link>
        </div>
      </div>
    )
  }
  if (!full.length) return null

  if (!open) {
    return (
      <button
        type="button" onClick={() => setOpen(true)} data-testid="waitlist-open"
        className="mt-3 inline-flex min-h-[32px] items-center gap-1.5 text-sm font-medium text-[var(--accent-text)] hover:underline"
      >
        <ListPlus className="h-4 w-4" aria-hidden="true" />
        {t('offer')}
      </button>
    )
  }

  const submit = async () => {
    if (!chosen) return
    const contact = await getContact()
    if (!contact) {
      toast.error(t('contactFirst'))
      return
    }
    join.mutate(
      { branchId, date, time: chosen, guests, ...contact },
      {
        onSuccess: (entry) => setJoined(entry),
        onError: (err) => toast.error(apiErrorMessage(err, t('failed'))),
      },
    )
  }

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-sunken)] p-4" data-testid="waitlist-offer">
      <div>
        <p className="text-sm font-medium text-[var(--fg)]">{t('title')}</p>
        <p className="mt-1 text-sm text-[var(--fg-secondary)]">{t('hint')}</p>
      </div>
      <div role="radiogroup" aria-label={t('pickTime')} className="flex flex-wrap gap-2">
        {full.map((slot) => (
          <button
            key={slot} type="button" role="radio" aria-checked={chosen === slot} dir="ltr"
            onClick={() => setTime(slot)}
            className={cn(
              'h-9 rounded-xl border-2 px-4 text-sm font-medium',
              chosen === slot
                ? 'border-[var(--accent-border)] bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'border-[var(--border)] text-[var(--fg-muted)] hover:border-[var(--accent-border)]/50',
            )}
          >
            {dt.clock(slot)}
          </button>
        ))}
      </div>
      {!signedIn && <p className="text-xs text-[var(--fg-muted)]">{t('signIn')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={submit} disabled={!chosen || !signedIn} loading={join.isPending} data-testid="waitlist-join">
          {chosen ? t('joinAt', { time: dt.clock(chosen) }) : t('join')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{t('cancel')}</Button>
      </div>
    </div>
  )
}
