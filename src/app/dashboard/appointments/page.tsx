'use client'

/**
 * The signed-in customer's salon / clinic appointments, latest first: move to
 * another free time with the same person, or cancel. Updates live.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import toast from 'react-hot-toast'
import { CalendarClock, ChevronLeft, ChevronRight, Clock, MapPin, UserRound } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useAppointmentTimes, useCancelAppointment, useMyAppointments, useRescheduleAppointment } from '@/hooks/appointments'
import { APPOINTMENT_REFUSALS, STATUS_TONE, refusalCode } from '@/components/appointments/status'
import type { Appointment } from '@/types/appointment'
import { cn } from '@/utils'

const PAGE_SIZE = 20

function MoveModal({ a, onClose }: { a: Appointment; onClose: () => void }) {
  const t = useTranslations('appointments.mine')
  const dt = useDateTime()
  const tRefusal = useTranslations('appointments.refusal')
  const { data: times, isLoading } = useAppointmentTimes({
    branchId: a.branch_id, serviceId: a.service_id ?? undefined, date: a.local_date, providerId: a.provider_id, excludeId: a.id,
  })
  const { mutate, isPending } = useRescheduleAppointment()
  const [time, setTime] = useState('')
  const options = (times ?? []).filter((f) => f.time !== a.local_time)
  return (
    <Modal open onClose={onClose} title={t('moveTitle', { service: a.service_name })} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-[var(--fg)]">{t('moveIntro', { person: a.provider_name, time: dt.clock(a.local_time) })}</p>
        {isLoading ? (
          <p className="text-sm text-[var(--fg-muted)]">…</p>
        ) : options.length === 0 ? (
          <p className="text-sm text-[var(--warning-text)]">{t('noOtherTimes')}</p>
        ) : (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('newTime')}>
            {options.map((f) => (
              <button
                key={f.time}
                type="button"
                role="radio"
                aria-checked={time === f.time}
                onClick={() => setTime(f.time)}
                className={cn('min-h-[40px] rounded-xl border px-3 text-sm', time === f.time ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]' : 'border-[var(--border)] text-[var(--fg)]')}
              >
                {dt.clock(f.time)}
              </button>
            ))}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t('keep')}</Button>
          <Button
            disabled={!time || isPending}
            onClick={() =>
              mutate(
                { id: a.id, time },
                {
                  onSuccess: (res) => {
                    toast.success(t('moved', { time: dt.clock(res.local_time) }))
                    onClose()
                  },
                  onError: (err) => {
                    const code = refusalCode(err)
                    toast.error(code && (APPOINTMENT_REFUSALS as readonly string[]).includes(code) ? tRefusal(code) : t('failed'))
                  },
                },
              )
            }
          >
            {isPending ? '…' : time ? t('moveTo', { time }) : t('newTime')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export default function MyAppointmentsPage() {
  const t = useTranslations('appointments.mine')
  const dt = useDateTime()
  const tStatus = useTranslations('appointments.status')
  const [page, setPage] = useState(1)
  const { data, isLoading, isError, refetch } = useMyAppointments(page)
  const cancel = useCancelAppointment()
  const [cancelling, setCancelling] = useState<Appointment | null>(null)
  const [moving, setMoving] = useState<Appointment | null>(null)
  const rows = data?.results ?? []
  const totalPages = Math.max(1, Math.ceil((data?.count ?? 0) / PAGE_SIZE))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)]">{t('title')}</h1>
          <p className="text-sm text-[var(--fg-muted)]">{t('subtitle')}</p>
        </div>
        <Link href="/reservation"><Button size="sm">{t('book')}</Button></Link>
      </div>

      {isLoading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 w-full rounded-2xl" />)}</div>
      ) : isError ? (
        <div className="space-y-3 rounded-2xl border border-[var(--border)] p-6 text-center">
          <p className="text-[var(--fg-muted)]">{t('loadFailed')}</p>
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>{t('retry')}</Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="space-y-2 rounded-2xl border border-dashed border-[var(--border)] p-10 text-center">
          <CalendarClock className="mx-auto h-8 w-8 text-[var(--fg-subtle)]" aria-hidden="true" />
          <p className="text-[var(--fg-muted)]">{t('empty')}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((a) => (
            <li key={a.id} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4" data-testid="my-appointment">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--fg)]">{a.service_name}</p>
                  <p className="text-sm text-[var(--fg-muted)]">
                    <MapPin className="me-1 inline h-3.5 w-3.5" aria-hidden="true" />
                    {[...new Set([a.business_name, a.branch_name].filter(Boolean))].join(' · ')}
                  </p>
                </div>
                <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', STATUS_TONE[a.status])}>{tStatus(a.status)}</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[var(--fg)]">
                <span><Clock className="me-1 inline h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />{dt.day(a.local_date)} · {dt.clock(a.local_time)}–{dt.clock(a.local_end_time)}</span>
                <span><UserRound className="me-1 inline h-4 w-4 text-[var(--fg-muted)]" aria-hidden="true" />{a.provider_name}</span>
                <span className="font-mono text-[var(--fg-muted)]">{a.code}</span>
              </div>
              {a.can_change && (
                <div className="flex flex-wrap gap-2">
                  {a.service_id && <Button size="sm" variant="secondary" onClick={() => setMoving(a)}>{t('move')}</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setCancelling(a)}>{t('cancel')}</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="ghost" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={t('prev')}>
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
          <span className="text-sm text-[var(--fg-muted)]">{page} / {totalPages}</span>
          <Button variant="ghost" size="icon-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label={t('next')}>
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      )}

      {moving && <MoveModal a={moving} onClose={() => setMoving(null)} />}
      <Modal open={cancelling !== null} onClose={() => setCancelling(null)} title={t('cancelTitle')} size="sm">
        {cancelling && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--fg)]">{t('cancelConfirm', { service: cancelling.service_name, time: dt.clock(cancelling.local_time), date: dt.day(cancelling.local_date) })}</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCancelling(null)}>{t('keep')}</Button>
              <Button
                variant="destructive"
                disabled={cancel.isPending}
                onClick={() =>
                  cancel.mutate(cancelling.id, {
                    onSuccess: () => toast.success(t('cancelled')),
                    onError: () => toast.error(t('failed')),
                    onSettled: () => setCancelling(null),
                  })
                }
              >
                {cancel.isPending ? '…' : t('cancel')}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
