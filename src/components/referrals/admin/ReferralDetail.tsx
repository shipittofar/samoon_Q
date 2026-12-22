'use client'

/** Superuser: one referral — people, money, flags, rules it joined with, its history, and decisions. */
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { Badge, EmailLink, Ltr, PhoneLink } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { STATUS_BADGE } from '@/components/referrals/status'
import { useMoney } from '@/components/referrals/useMoney'
import { useDateTime } from '@/i18n/hooks'
import { apiErrorMessage } from '@/services/superadmin.service'
import { referralService, type AdminReferral, type Person } from '@/services/referral.service'

function PersonBlock({ label, person }: { label: string; person: Person }) {
  return (
    <div className="rounded-xl border border-[var(--border)] p-3 text-sm">
      <p className="text-xs text-[var(--fg-muted)]">{label}</p>
      <p className="font-medium text-[var(--fg)]">{person.name || '—'}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--fg-muted)]">
        <PhoneLink value={person.phone} />
        <EmailLink value={person.email} />
      </div>
    </div>
  )
}

export function ReferralDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const t = useTranslations('referrals')
  const money = useMoney()
  const dt = useDateTime()
  const [row, setRow] = useState<AdminReferral | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    referralService.admin.referral(id).then(setRow).catch((err) => toast.error(apiErrorMessage(err, 'Error')))
  }, [id])

  const act = async (action: 'approve' | 'pay' | 'reject' | 'reverse') => {
    if ((action === 'reject' || action === 'reverse') && !reason.trim()) {
      toast.error(t('admin.reasonNeeded'))
      return
    }
    if (action === 'reverse' && !window.confirm(t('admin.reverseConfirm'))) return
    setBusy(action)
    try {
      const next =
        action === 'approve' ? await referralService.admin.approve(id, { reason })
          : action === 'pay' ? await referralService.admin.approve(id, { reason, payNow: true })
            : action === 'reject' ? await referralService.admin.reject(id, reason)
              : await referralService.admin.reverse(id, reason)
      setRow(next)
      setReason('')
      toast.success(t('admin.done'))
      onChanged()
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Error'))
    } finally {
      setBusy(null)
    }
  }

  const open = row ? ['pending', 'qualified', 'review'].includes(row.status) : false
  return (
    <Modal open onClose={onClose} title={t('admin.detailTitle')} size="xl">
      {!row ? null : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={STATUS_BADGE[row.status]}>{t(`status.${row.status}`)}</Badge>
            <span className="text-xs text-[var(--fg-muted)]">
              {t('admin.code')} <Ltr className="font-mono">{row.code}</Ltr> · {t(`source.${row.source}`)} · {row.programName}
            </span>
          </div>
          {row.flags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {row.flags.map((f) => (
                <Badge key={f} variant="warning">{t(`flag.${f}`)}</Badge>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <PersonBlock label={t('admin.referrer')} person={row.referrer} />
            <PersonBlock label={t('admin.referee')} person={row.referee} />
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            {[
              [t('admin.joined'), dt.format(row.createdAt)],
              [t('admin.deadline'), dt.format(row.qualifyDeadline)],
              [t('admin.qualifiedAt'), row.qualifiedAt ? dt.format(row.qualifiedAt) : '—'],
              [t('admin.releaseAt'), row.releaseAt ? dt.format(row.releaseAt) : '—'],
              [t('admin.rewardedAt'), row.rewardedAt ? dt.format(row.rewardedAt) : '—'],
              [t('admin.order'), row.orderNumber ? `#${row.orderNumber}` : row.appointmentId ? t('admin.appointment') : '—'],
              [t('admin.orderAmount'), row.orderAmount ? money(row.orderAmount, row.currency) : '—'],
              [t('admin.referrerAmount'), money(row.referrerAmount, row.currency)],
              [t('admin.refereeAmount'), money(row.refereeAmount, row.currency)],
              [t('admin.ip'), row.signupIp || '—'],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-[var(--fg-muted)]">{k}</dt>
                <dd className="text-[var(--fg)]">{k === t('admin.ip') ? <Ltr>{v}</Ltr> : v}</dd>
              </div>
            ))}
          </dl>
          {row.reason && <p className="text-[var(--fg-muted)]">{t('admin.reason')}: {row.reason}</p>}

          {row.events && row.events.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold text-[var(--fg)]">{t('admin.timeline')}</p>
              <ol className="space-y-1 border-s border-[var(--border)] ps-3">
                {row.events.map((e, i) => (
                  <li key={i} className="text-xs">
                    <span className="text-[var(--fg)]">{t.has(`event.${e.action}`) ? t(`event.${e.action}`) : e.action}</span>
                    <span className="text-[var(--fg-muted)]">
                      {' · '}{dt.format(e.at)}{e.by ? ` · ${e.by.name || e.by.email}` : ''}{e.note ? ` · ${e.note}` : ''}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {(open || row.status === 'rewarded') && (
            <div className="space-y-2 rounded-xl border border-[var(--border)] p-3">
              <Input label={t('admin.reason')} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
              <div className="flex flex-wrap justify-end gap-2">
                {row.status === 'review' && (
                  <Button size="sm" variant="secondary" loading={busy === 'approve'} onClick={() => act('approve')}>
                    {t('admin.approve')}
                  </Button>
                )}
                {(row.status === 'review' || row.status === 'qualified') && (
                  <Button size="sm" loading={busy === 'pay'} onClick={() => act('pay')}>
                    {t('admin.payNow')}
                  </Button>
                )}
                {open && (
                  <Button size="sm" variant="destructive" loading={busy === 'reject'} onClick={() => act('reject')}>
                    {t('admin.reject')}
                  </Button>
                )}
                {row.status === 'rewarded' && (
                  <Button size="sm" variant="destructive" loading={busy === 'reverse'} onClick={() => act('reverse')}>
                    {t('admin.reverse')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
