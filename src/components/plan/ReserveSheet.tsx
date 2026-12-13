'use client'

/**
 * Screen 4 — reserve a table at a route stop without leaving the route.
 * The time closest to when the customer arrives is picked for them; once
 * booked, the stop is pinned to that time. A salon or clinic that takes
 * appointments books one instead (service, person, time).
 */
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import toast from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import { Minus, Plus } from 'lucide-react'
import { useAvailableSlots, useCreateReservation } from '@/hooks'
import { useAuthStore } from '@/stores'
import { useDayPlanStore } from '@/stores/day-plan-store'
import { localDay, slotForArrival } from '@/lib/planner/stop-booking'
import { formatClock } from '@/lib/planner/plan'
import { RouteSheet } from './RouteSheet'
import { cn } from '@/utils'
import { AppointmentBooking } from '@/components/appointments/AppointmentBooking'
import { useAppointmentCatalog } from '@/hooks/appointments'

const REFUSALS = ['reservation_time_unavailable', 'reservation_already_booked', 'party_size_exceeds_capacity', 'reservations_disabled']

export interface SheetStop {
  taskId: string
  tenantId: string
  tenantName: string
  branchId: string
  branchName: string
  /** Arrival, minutes past midnight. */
  arriveMin: number
}

export function ReserveSheet({ stop, onClose }: { stop: SheetStop; onClose: () => void }) {
  const t = useTranslations('planner')
  const { data: catalog, isLoading } = useAppointmentCatalog(stop.branchId)
  const addBooking = useDayPlanStore((s) => s.addBooking)
  const updateTask = useDayPlanStore((s) => s.updateTask)
  const day = useMemo(() => localDay(), [])
  if (isLoading) {
    return (
      <RouteSheet title={t('reserveTitle', { name: stop.tenantName })} subtitle={stop.branchName} onClose={onClose}>
        <p className="py-6 text-center text-sm text-[var(--fg-muted)]">…</p>
      </RouteSheet>
    )
  }
  if (!catalog?.enabled) return <TableSheet stop={stop} onClose={onClose} />
  return (
    <RouteSheet title={t('appointmentTitle', { name: stop.tenantName })} subtitle={stop.branchName} onClose={onClose}>
      <AppointmentBooking
        branchId={stop.branchId}
        catalog={catalog}
        day={day}
        fromMin={stop.arriveMin}
        onBooked={(a) => {
          addBooking(stop.taskId, {
            kind: 'appointment', at: a.local_time, ref: a.code, status: a.status, day, id: a.id,
            serviceId: a.service_id ?? undefined, providerId: a.provider_id, branchId: a.branch_id,
          })
          updateTask(stop.taskId, { at: a.local_time })
          onClose()
        }}
      />
    </RouteSheet>
  )
}

function TableSheet({ stop, onClose }: { stop: SheetStop; onClose: () => void }) {
  const t = useTranslations('planner')
  const dt = useDateTime()
  const tRes = useTranslations('reservation')
  const qc = useQueryClient()
  const { user, isAuthenticated } = useAuthStore()
  const addBooking = useDayPlanStore((s) => s.addBooking)
  const updateTask = useDayPlanStore((s) => s.updateTask)
  const [guests, setGuests] = useState(2)
  const day = useMemo(() => localDay(), [])
  const { data: slots, isLoading } = useAvailableSlots(day, stop.branchId, guests)
  const suggested = slotForArrival(slots, stop.arriveMin)
  const [time, setTime] = useState<string | null>(null)
  useEffect(() => {
    setTime((cur) => (cur && slots?.includes(cur) ? cur : suggested))
  }, [slots, suggested])
  const [phone, setPhone] = useState('')
  useEffect(() => setPhone(user?.phone_number ?? ''), [user?.phone_number])
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ')
  const { mutate, isPending } = useCreateReservation()

  const submit = () => {
    if (!time) return
    mutate(
      { branch_id: stop.branchId, date: day, time, guests, name: name || phone, phone_number: phone, notes: '' },
      {
        onSuccess: (res) => {
          addBooking(stop.taskId, {
            kind: 'reservation', at: res.time?.slice(0, 5) || time, ref: res.confirmation_code ?? '', status: res.status, day,
            id: res.id, guests,
          })
          updateTask(stop.taskId, { at: time })
          toast.success(res.status === 'pending' ? tRes('requestSentToast') : tRes('reservationConfirmedToast'))
          onClose()
        },
        onError: (err) => {
          const code = (err as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code
          toast.error(code && REFUSALS.includes(code) ? tRes(`refusal.${code}`) : tRes('reservationFailed'))
          void qc.invalidateQueries({ queryKey: ['available-slots'] })
        },
      },
    )
  }

  return (
    <RouteSheet title={t('reserveTitle', { name: stop.tenantName })} subtitle={stop.branchName} onClose={onClose}>
      {!isAuthenticated ? (
        <div className="space-y-3 pb-2">
          <p className="text-sm text-[var(--fg)]">{tRes('signInToReserve')}</p>
          <Link href="/login?redirect=%2Fplan" className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)]">
            {tRes('signIn')}
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--fg)]">{t('reserveTime')}</p>
            {isLoading ? (
              <p className="text-sm text-[var(--fg-muted)]">…</p>
            ) : !slots?.length ? (
              <p className="text-sm text-[var(--fg-muted)]" data-testid="reserve-no-slots">{t('reserveNoSlots')}</p>
            ) : (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('reserveTime')}>
                {slots.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={time === s}
                    onClick={() => setTime(s)}
                    className={cn(
                      'inline-flex min-h-[40px] items-center gap-1 rounded-full border px-3 text-sm',
                      time === s ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]' : 'border-[var(--border)] text-[var(--fg)]',
                    )}
                  >
                    <span dir="ltr">{dt.clock(s)}</span>
                    {s === suggested && <span className="text-xs opacity-80">· {t('atArrival')}</span>}
                  </button>
                ))}
              </div>
            )}
            <p className="text-xs text-[var(--fg-subtle)]">{t('arriveAround', { time: formatClock(stop.arriveMin) })}</p>
          </div>

          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-[var(--fg)]">{tRes('guests')}</p>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setGuests((g) => Math.max(1, g - 1))} aria-label={t('fewerGuests')} className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)]">
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="w-6 text-center text-lg font-semibold" aria-live="polite">{guests}</span>
              <button type="button" onClick={() => setGuests((g) => Math.min(20, g + 1))} aria-label={t('moreGuests')} className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)]">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {!user?.phone_number && (
            <label className="block space-y-1">
              <span className="text-sm font-medium text-[var(--fg)]">{tRes('phone_number')}</span>
              <input type="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm" />
            </label>
          )}

          <button
            type="button"
            onClick={submit}
            disabled={!time || isPending || phone.replace(/\D/g, '').length < 10}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--accent)] text-base font-semibold text-[var(--accent-fg)] disabled:opacity-50"
          >
            {isPending ? '…' : time ? t('reserveConfirm', { time }) : t('reserveConfirmNoTime')}
          </button>
        </div>
      )}
    </RouteSheet>
  )
}
