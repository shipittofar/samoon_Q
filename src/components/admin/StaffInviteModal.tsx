'use client'

/**
 * Console Staff — invite one existing Samoon account. The admin types the
 * person's full email or phone number; the one matching account is shown and
 * picked (no partial or name search), then the first role grant is set.
 */

import { useState, type KeyboardEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Search, UserX } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Ltr } from '@/components/ui/Ltr'
import {
  AssignmentFormFields,
  emptyAssignmentForm,
  requiresAssignmentLocations,
  type AssignmentFormState,
} from '@/components/admin/AssignmentFormFields'
import { useInviteStaff, useLookupStaffUser } from '@/hooks'
import { getApiErrorMessage } from '@/api/errors'
import type { StaffUserLookup } from '@/types/staff'
import toast from 'react-hot-toast'

export interface StaffInviteModalProps {
  tenantId: string
  open: boolean
  onClose: () => void
}

type FoundUser = Extract<StaffUserLookup, { found: true }>

/** Statuses that already make the person part of this tenant's staff. */
const BLOCKING_STATUSES = new Set(['active', 'pending', 'suspended'])

function initials(first: string, last: string): string {
  return `${first.trim().charAt(0)}${last.trim().charAt(0)}`.trim() || '?'
}

export function StaffInviteModal({ tenantId, open, onClose }: StaffInviteModalProps) {
  const t = useTranslations('console')
  const inviteStaff = useInviteStaff(tenantId)
  const lookup = useLookupStaffUser(tenantId)

  const [identifier, setIdentifier] = useState('')
  const [result, setResult] = useState<StaffUserLookup | null>(null)
  const [selected, setSelected] = useState<FoundUser | null>(null)
  const [form, setForm] = useState<AssignmentFormState>(emptyAssignmentForm())
  const [errors, setErrors] = useState<{ user?: string; role?: string; locations?: string }>({})

  function reset() {
    setIdentifier('')
    setResult(null)
    setSelected(null)
    setForm(emptyAssignmentForm())
    setErrors({})
    lookup.reset()
  }

  function handleClose() {
    reset()
    onClose()
  }

  function runLookup() {
    const typed = identifier.trim()
    if (!typed) {
      setErrors((e) => ({ ...e, user: t('inviteLookupRequiredError') }))
      return
    }
    if (lookup.isPending) return
    setErrors((e) => ({ ...e, user: undefined }))
    setResult(null)
    lookup.mutate(typed, {
      onSuccess: (res) => setResult(res),
      onError: (err) => setErrors((e) => ({ ...e, user: getApiErrorMessage(err, t('inviteLookupFailed')) })),
    })
  }

  function onIdentifierKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      runLookup()
    }
  }

  function validate(): boolean {
    const next: typeof errors = {}
    if (!selected) next.user = t('inviteLookupSelectFirstError')
    if (!form.roleId) next.role = t('roleRequiredError')
    if (requiresAssignmentLocations(form.allLocations, form.locationIds)) {
      next.locations = t('branchRequiredForRoleError')
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (inviteStaff.isPending) return
    if (!validate() || !selected) return

    inviteStaff.mutate(
      {
        userId: selected.user.id,
        email: identifier.trim(),
        role_id: form.roleId,
        location_ids: form.allLocations ? [] : form.locationIds,
        all_locations: form.allLocations,
        mode: form.mode,
        valid_from: form.validFrom || null,
        valid_until: form.validUntil || null,
      },
      {
        onSuccess: () => {
          toast.success(t('inviteSentSuccessfully'))
          handleClose()
        },
        onError: (err) => {
          toast.error(getApiErrorMessage(err, t('failedToSendInviteRetry')))
        },
      },
    )
  }

  const found = result && result.found ? result : null
  const displayName = (u: FoundUser) =>
    `${u.user.firstName} ${u.user.lastName}`.trim() || t('inviteLookupNoName')
  const blockedReason = found
    ? found.isOwner
      ? t('inviteLookupIsOwner', { name: displayName(found) })
      : found.membershipStatus === 'pending'
        ? t('inviteLookupAlreadyInvited', { name: displayName(found) })
        : found.membershipStatus && BLOCKING_STATUSES.has(found.membershipStatus)
          ? t('inviteLookupAlreadyMember', { name: displayName(found) })
          : null
    : null

  function userCard(u: FoundUser, action: React.ReactNode, tone: 'accent' | 'plain') {
    return (
      <div
        className={
          tone === 'accent'
            ? 'flex items-center gap-3 rounded-md border border-[var(--accent)] bg-[var(--accent)]/5 px-3 py-2'
            : 'flex items-center gap-3 rounded-md border px-3 py-2'
        }
      >
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-xs font-semibold text-[var(--accent-text)]"
        >
          {initials(u.user.firstName, u.user.lastName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{displayName(u)}</p>
          {u.user.contact && (
            <p className="truncate text-xs text-[var(--fg-muted)]">
              <Ltr>{u.user.contact}</Ltr>
            </p>
          )}
        </div>
        {action}
      </div>
    )
  }

  return (
    <Modal open={open} onClose={handleClose} title={t('inviteStaffModalTitle')} size="xl">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="staff-invite-identifier" className="block text-sm font-medium mb-1.5">
            {t('inviteLookupLabel')}
          </label>

          {selected ? (
            userCard(
              selected,
              <button
                type="button"
                onClick={() => {
                  setSelected(null)
                  setResult(null)
                }}
                className="rounded-md border px-3 py-1 text-xs hover:bg-[var(--card-hover)]"
              >
                {t('inviteLookupChange')}
              </button>,
              'accent',
            )
          ) : (
            <>
              <div className="flex gap-2">
                <input
                  id="staff-invite-identifier"
                  type="text"
                  inputMode="email"
                  autoComplete="off"
                  dir="ltr"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value)
                    setResult(null)
                  }}
                  onKeyDown={onIdentifierKey}
                  aria-invalid={!!errors.user}
                  aria-describedby={errors.user ? 'staff-invite-identifier-error' : undefined}
                  className="min-w-0 flex-1 rounded-md border px-3 py-2 text-sm"
                  placeholder={t('inviteLookupPlaceholder')}
                />
                <button
                  type="button"
                  onClick={runLookup}
                  disabled={lookup.isPending}
                  className="flex shrink-0 items-center gap-1.5 rounded-md border px-4 py-2 text-sm hover:bg-[var(--card-hover)] disabled:opacity-50"
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                  {lookup.isPending ? t('inviteLookupSearching') : t('inviteLookupButton')}
                </button>
              </div>

              <div aria-live="polite">
                {result && !result.found && (
                  <p className="mt-2 flex items-center gap-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-3 py-2 text-sm text-[var(--warning-text)]">
                    <UserX className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t('inviteLookupNotFound')}
                  </p>
                )}
                {found && (
                  <div className="mt-2">
                    {blockedReason ? (
                      userCard(
                        found,
                        <span className="text-xs text-[var(--fg-muted)]">{blockedReason}</span>,
                        'plain',
                      )
                    ) : (
                      userCard(
                        found,
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(found)
                            setErrors((e) => ({ ...e, user: undefined }))
                          }}
                          className="rounded-md bg-[var(--info)] px-3 py-1 text-xs font-medium text-[var(--info-fg)] hover:bg-[var(--info-hover)]"
                        >
                          {t('inviteLookupSelect')}
                        </button>,
                        'plain',
                      )
                    )}
                  </div>
                )}
              </div>
            </>
          )}
          {errors.user && (
            <p id="staff-invite-identifier-error" className="mt-1.5 text-xs text-[var(--danger-text)]">
              {errors.user}
            </p>
          )}
        </div>

        <AssignmentFormFields
          tenantId={tenantId}
          form={form}
          onChange={setForm}
          roleError={errors.role}
          locationsError={errors.locations}
        />

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md border px-4 py-2 text-sm hover:bg-[var(--card-hover)]"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={inviteStaff.isPending}
            className="rounded-md bg-[var(--info)] px-4 py-2 text-sm font-medium text-[var(--info-fg)] hover:bg-[var(--info-hover)] disabled:opacity-50"
          >
            {inviteStaff.isPending ? t('sendingInviteEllipsis') : t('sendInviteLabel')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
