'use client'

/**
 * My invitations: businesses that invited the signed-in person to their
 * staff. Accept to join (the console opens), or decline.
 */
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Building2, Check, MapPin, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAnswerInvitation, useMyInvitations } from '@/hooks'
import { useDateTime, useLocalizedNumber } from '@/i18n/hooks'
import { getApiErrorMessage } from '@/api/errors'
import type { MyInvitation } from '@/types/staff'

export default function DashboardInvitationsPage() {
  const t = useTranslations('dashboard')
  const { data: invitations = [], isLoading, isError, refetch } = useMyInvitations()

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-[var(--fg)]">{t('invitationsTitle')}</h1>
        <p className="text-sm text-[var(--fg-muted)]">{t('invitationsIntro')}</p>
      </header>

      {isLoading ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('invitationsLoading')}</p>
      ) : isError ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-6 text-sm">
          <p className="text-[var(--danger-text)]">{t('invitationsLoadFailed')}</p>
          <button type="button" onClick={() => refetch()} className="mt-3 rounded-lg border px-3 py-1.5 text-sm hover:bg-[var(--card-hover)]">
            {t('invitationsRetry')}
          </button>
        </div>
      ) : invitations.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-center">
          <p className="font-medium text-[var(--fg)]">{t('invitationsEmptyTitle')}</p>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">{t('invitationsEmptyBody')}</p>
        </div>
      ) : (
        <ul className="space-y-4">
          {invitations.map((inv) => (
            <InvitationCard key={inv.id} invitation={inv} />
          ))}
        </ul>
      )}
    </div>
  )
}

function InvitationCard({ invitation }: { invitation: MyInvitation }) {
  const t = useTranslations('dashboard')
  const dt = useDateTime()
  const { formatList } = useLocalizedNumber()
  const router = useRouter()
  const answer = useAnswerInvitation()
  const busy = answer.isPending

  function respond(choice: 'accept' | 'decline') {
    if (busy) return
    if (choice === 'decline' && !window.confirm(t('invitationsDeclineConfirm', { business: invitation.business.name }))) return
    answer.mutate(
      { id: invitation.id, answer: choice },
      {
        onSuccess: () => {
          if (choice === 'accept') {
            toast.success(t('invitationsAccepted', { business: invitation.business.name }))
            router.push('/console')
          } else {
            toast.success(t('invitationsDeclined'))
          }
        },
        onError: (err) => toast.error(getApiErrorMessage(err, t('invitationsAnswerFailed'))),
      },
    )
  }

  return (
    <li className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-subtle)] text-[var(--accent-text)]">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[var(--fg)]">{invitation.business.name}</p>
          <p className="text-xs text-[var(--fg-muted)]">
            {invitation.invitedBy
              ? t('invitationsFromOn', { name: invitation.invitedBy, date: dt.format(invitation.invitedAt, 'date') })
              : t('invitationsOn', { date: dt.format(invitation.invitedAt, 'date') })}
          </p>
        </div>
      </div>

      {invitation.roles.length > 0 && (
        <dl className="mt-4 space-y-2 rounded-xl bg-[var(--bg)] p-3 text-sm">
          {invitation.roles.map((role, i) => (
            <div key={`${role.slug}-${i}`} className="space-y-1">
              <dt className="font-medium text-[var(--fg)]">
                {role.name}
                <span className="ms-2 text-xs font-normal text-[var(--fg-muted)]">
                  {role.mode === 'read' ? t('invitationsModeRead') : t('invitationsModeManage')}
                </span>
              </dt>
              <dd className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {role.allLocations ? t('invitationsAllBranches') : formatList(role.locations)}
              </dd>
              {(role.validFrom || role.validUntil) && (
                <dd className="text-xs text-[var(--fg-muted)]">
                  {role.validFrom && t('invitationsFrom', { date: dt.format(role.validFrom, 'dateTime') })}
                  {role.validFrom && role.validUntil && ' · '}
                  {role.validUntil && t('invitationsUntil', { date: dt.format(role.validUntil, 'dateTime') })}
                </dd>
              )}
            </div>
          ))}
        </dl>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => respond('decline')}
          disabled={busy}
          className="flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm hover:bg-[var(--card-hover)] disabled:opacity-50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          {t('invitationsDecline')}
        </button>
        <button
          type="button"
          onClick={() => respond('accept')}
          disabled={busy}
          className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90 disabled:opacity-50"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          {t('invitationsAccept')}
        </button>
      </div>
    </li>
  )
}
