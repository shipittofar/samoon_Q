'use client'

/**
 * A branch's appointments for one day: who comes when, to whom, for what,
 * and the next step for each (confirm, arrived, done, no-show, cancel).
 * Done charges the platform commission; payment itself is at the venue.
 */
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import toast from 'react-hot-toast'
import { CalendarClock, ChevronLeft, ChevronRight, Phone, Settings2 } from 'lucide-react'
import { Skeleton, Ltr } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { selectClass } from '@/components/superadmin/shared'
import { usePermission } from '@/hooks'
import { useConsoleAppointments, useProviders, useSetAppointmentStatus } from '@/hooks/appointments'
import { useBranchChoice } from '@/components/appointments/useBranchChoice'
import { STATUS_TONE, refusalCode, shiftDay } from '@/components/appointments/status'
import { APPOINTMENT_NEXT, type Appointment, type AppointmentStatus } from '@/types/appointment'
import { cn } from '@/utils'
import { DateField } from '@/components/ui/DateField'
import { branchTimeZone, todayIn } from '@/lib/datetime'

const STATUSES: AppointmentStatus[] = ['pending', 'confirmed', 'arrived', 'completed', 'no_show', 'cancelled']
const MINE = 'mine'

function Row({ a, canManage }: { a: Appointment; canManage: boolean }) {
  const t = useTranslations('appointments')
  const dt = useDateTime()
  const { mutate, isPending, variables } = useSetAppointmentStatus()
  const move = (status: AppointmentStatus) =>
    mutate(
      { id: a.id, status },
      {
        onSuccess: () => toast.success(t(`statusToast.${status}`)),
        onError: (err) => toast.error(refusalCode(err) === 'invalid_appointment_status_transition' ? t('statusStale') : t('statusFailed')),
      },
    )
  return (
    <li className="flex flex-wrap items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4" data-testid="appointment-row">
      <div className="w-20 shrink-0">
        <p className="text-lg font-semibold tabular-nums text-[var(--fg)]">{dt.clock(a.local_time)}</p>
        <p className="text-xs tabular-nums text-[var(--fg-muted)]">{t('until', { time: dt.clock(a.local_end_time) })}</p>
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium text-[var(--fg)]">
          {a.service_name} <span className="font-normal text-[var(--fg-muted)]">· {a.provider_name}</span>
        </p>
        <p className="text-sm text-[var(--fg-muted)]">
          {a.guest_name}
          {a.guest_phone && (
            <a href={`tel:${a.guest_phone}`} className="ms-2 inline-flex items-center gap-1 text-[var(--accent-text)]">
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              <Ltr>{a.guest_phone}</Ltr>
            </a>
          )}
        </p>
        {a.notes && <p className="text-sm text-[var(--fg)]">“{a.notes}”</p>}
      </div>
      <div className="flex flex-col items-end gap-2">
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', STATUS_TONE[a.status])}>{t(`status.${a.status}`)}</span>
        {canManage && APPOINTMENT_NEXT[a.status].length > 0 && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {APPOINTMENT_NEXT[a.status].map((s) => (
              <Button
                key={s}
                size="sm"
                variant={s === 'cancelled' || s === 'no_show' ? 'ghost' : s === APPOINTMENT_NEXT[a.status][0] ? 'default' : 'secondary'}
                disabled={isPending}
                onClick={() => move(s)}
              >
                {isPending && variables?.status === s ? '…' : t(`action.${s}`)}
              </Button>
            ))}
          </div>
        )}
      </div>
    </li>
  )
}

function Content() {
  const t = useTranslations('appointments')
  const canManage = usePermission('reservations.manage')
  const manageSettings = usePermission('settings.manage')
  const manageBranches = usePermission('branches.manage')
  const canSetup = manageSettings || manageBranches
  const { branches, branchId, setBranchId } = useBranchChoice()
  // "Today" is the branch's today (its zone), not the device's.
  const today = todayIn(branchTimeZone(branches.find((b) => b.id === branchId)?.timeZone))
  const [pickedDay, setDay] = useState('')
  const day = pickedDay || today
  // A provider id, MINE (the providers linked to my account) or '' (everyone).
  const [provider, setProvider] = useState('')
  const [status, setStatus] = useState<AppointmentStatus | ''>('')
  const filters = useMemo(
    () => ({
      date: day,
      ...(branchId ? { branch_id: branchId } : {}),
      ...(provider === MINE ? { mine: true } : provider ? { provider_id: provider } : {}),
      ...(status ? { status } : {}),
    }),
    [day, branchId, provider, status],
  )
  const { data, isLoading, isError, refetch } = useConsoleAppointments(filters)
  const { data: providers = [] } = useProviders(branchId || undefined)
  // Kept across filter changes so the choices do not flicker while a day loads.
  const [scope, setScope] = useState({ mine: [] as string[], ownOnly: false })
  useEffect(() => {
    if (!data) return
    const mine = data.my_provider_ids ?? []
    const ownOnly = !!data.own_only
    setScope((prev) => (prev.ownOnly === ownOnly && prev.mine.join() === mine.join() ? prev : { mine, ownOnly }))
  }, [data])
  const rows = data?.results ?? []
  const total = Object.values(data?.counts ?? {}).reduce((n, c) => n + (c ?? 0), 0)

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-[var(--font-display)] text-3xl font-bold text-[var(--fg)]">{t('title')}</h1>
          <p className="mt-1 text-[var(--fg-muted)]">{t('subtitle')}</p>
        </div>
        {canSetup && (
          <Link href="/console/appointments/setup">
            <Button variant="secondary" size="sm">
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              {t('setupLink')}
            </Button>
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {branches.length > 1 && (
          <select className={selectClass} value={branchId} onChange={(e) => { setBranchId(e.target.value); setProvider('') }} aria-label={t('branch')}>
            <option value="">{t('allBranches')}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <div className="flex items-center gap-1 rounded-xl border border-[var(--border)] p-1">
          <button type="button" className="rounded-lg p-2 hover:bg-[var(--card-hover)]" onClick={() => setDay(shiftDay(day, -1))} aria-label={t('prevDay')}>
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
          <DateField value={day} onChange={(v) => v && setDay(v)} required className="border-0 bg-transparent px-2 py-1.5" aria-label={t('day')} />
          <button type="button" className="rounded-lg p-2 hover:bg-[var(--card-hover)]" onClick={() => setDay(shiftDay(day, 1))} aria-label={t('nextDay')}>
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
        {day !== today && <Button size="sm" variant="ghost" onClick={() => setDay(today)}>{t('today')}</Button>}
      </div>

      {scope.ownOnly ? (
        <p className="rounded-xl bg-[var(--card-hover)] px-3 py-2 text-sm text-[var(--fg-muted)]" data-testid="appointments-own-only">
          {t('ownOnly')}
        </p>
      ) : providers.length > 0 && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('provider')}>
          {[
            { id: '', name: t('everyone') },
            ...(scope.mine.length > 0 ? [{ id: MINE, name: t('onlyMine') }] : []),
            ...providers,
          ].map((p) => (
            <button
              key={p.id || 'all'}
              type="button"
              role="radio"
              aria-checked={provider === p.id}
              onClick={() => setProvider(p.id)}
              className={cn(
                'min-h-[36px] rounded-full border px-3 text-sm',
                provider === p.id ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]' : 'border-[var(--border)] text-[var(--fg)]',
              )}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2 text-sm">
        <button type="button" onClick={() => setStatus('')} className={cn('rounded-lg px-2.5 py-1', !status ? 'bg-[var(--card-hover)] font-medium text-[var(--fg)]' : 'text-[var(--fg-muted)]')}>
          {t('allStatuses', { count: total })}
        </button>
        {STATUSES.filter((s) => data?.counts?.[s]).map((s) => (
          <button key={s} type="button" onClick={() => setStatus(s)} className={cn('rounded-lg px-2.5 py-1', status === s ? 'bg-[var(--card-hover)] font-medium text-[var(--fg)]' : 'text-[var(--fg-muted)]')}>
            {t(`status.${s}`)} · {data?.counts?.[s]}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full rounded-2xl" />)}</div>
      ) : isError ? (
        <div className="space-y-3 rounded-2xl border border-[var(--border)] p-6 text-center">
          <p className="text-[var(--fg-muted)]">{t('loadFailed')}</p>
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>{t('retry')}</Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-dashed border-[var(--border)] p-10 text-center" data-testid="appointments-empty">
          <CalendarClock className="mx-auto h-8 w-8 text-[var(--fg-subtle)]" aria-hidden="true" />
          <p className="text-[var(--fg-muted)]">{t('emptyDay')}</p>
          {providers.length === 0 && branchId && canSetup && (
            <Link href="/console/appointments/setup" className="text-sm text-[var(--accent-text)] underline-offset-4 hover:underline">{t('emptyNoProviders')}</Link>
          )}
        </div>
      ) : (
        <ol className="space-y-2">{rows.map((a) => <Row key={a.id} a={a} canManage={canManage} />)}</ol>
      )}
    </div>
  )
}

export default function ConsoleAppointmentsPage() {
  return (
    <PermissionGuard permission="reservations.view" fallback={<AccessDenied />}>
      <ErrorBoundary feature="ConsoleAppointments">
        <Content />
      </ErrorBoundary>
    </PermissionGuard>
  )
}
