'use client'

/**
 * Screen 9: running late for a table or an appointment booked from the
 * route. Offers today's free times from the new arrival on and moves the
 * same booking (the business is told); the stop is pinned to the new time.
 * An appointment stays with the same person.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import toast from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import { useAvailableSlots, useRescheduleReservation } from '@/hooks'
import { useAppointmentTimes, useRescheduleAppointment } from '@/hooks/appointments'
import { useDayPlanStore, type StopBooking } from '@/stores/day-plan-store'
import { localDay, slotForArrival } from '@/lib/planner/stop-booking'
import { formatClock, parseClock } from '@/lib/planner/plan'
import { APPOINTMENT_REFUSALS, refusalCode } from '@/components/appointments/status'
import { RouteSheet } from './RouteSheet'
import type { SheetStop } from './ReserveSheet'
import { cn } from '@/utils'

const REFUSALS = ['reservation_time_unavailable', 'reservation_already_booked', 'reservations_disabled']

interface MoveProps {
  stop: SheetStop
  booking: StopBooking
  onClose: () => void
}

interface Mover {
  free: string[] | undefined
  isLoading: boolean
  isPending: boolean
  move: (time: string, done: (at: string, status?: string) => void, failed: (err: unknown) => void) => void
}

function useTableMover({ stop, booking }: MoveProps, day: string): Mover {
  const { data, isLoading } = useAvailableSlots(day, stop.branchId, booking.guests ?? 2)
  const { mutate, isPending } = useRescheduleReservation()
  return {
    free: data,
    isLoading,
    isPending,
    move: (time, done, failed) =>
      mutate({ id: booking.id!, time }, { onSuccess: (res) => done(res.time?.slice(0, 5) || time, res.status), onError: failed }),
  }
}

function useAppointmentMover({ stop, booking }: MoveProps, day: string, on: boolean): Mover {
  const { data, isLoading } = useAppointmentTimes({
    branchId: on ? booking.branchId ?? stop.branchId : undefined,
    serviceId: booking.serviceId,
    date: day,
    providerId: booking.providerId,
    excludeId: booking.id,
  })
  const { mutate, isPending } = useRescheduleAppointment()
  const free = useMemo(() => data?.map((f) => f.time), [data])
  return {
    free,
    isLoading,
    isPending,
    move: (time, done, failed) =>
      mutate({ id: booking.id!, time }, { onSuccess: (res) => done(res.local_time || time, res.status), onError: failed }),
  }
}

export function MoveBookingSheet({ stop, booking, onClose }: MoveProps) {
  const t = useTranslations('planner')
  const dt = useDateTime()
  const tRes = useTranslations('reservation')
  const tRefusal = useTranslations('appointments.refusal')
  const qc = useQueryClient()
  const updateBooking = useDayPlanStore((s) => s.updateBooking)
  const updateTask = useDayPlanStore((s) => s.updateTask)
  const day = useMemo(() => localDay(), [])
  const isAppointment = booking.kind === 'appointment'
  // Both hooks always run (rules of hooks); only one is queried.
  const table = useTableMover({ stop, booking: isAppointment ? { ...booking, guests: 0 } : booking, onClose }, isAppointment ? '' : day)
  const appointment = useAppointmentMover({ stop, booking, onClose }, day, isAppointment)
  const mover = isAppointment ? appointment : table
  // Only times the customer can still reach.
  const slots = useMemo(() => (mover.free ?? []).filter((s) => (parseClock(s) ?? 0) >= stop.arriveMin - 5).sort(), [mover.free, stop.arriveMin])
  const suggested = slotForArrival(slots, stop.arriveMin)
  const [time, setTime] = useState<string | null>(null)
  useEffect(() => setTime((cur) => (cur && slots.includes(cur) ? cur : suggested)), [slots, suggested])

  const submit = () => {
    if (!time || !booking.id) return
    mover.move(
      time,
      (at, status) => {
        updateBooking(stop.taskId, booking.ref, { at, status: status ?? booking.status })
        updateTask(stop.taskId, { at })
        toast.success(t('movedToast', { time: at }))
        onClose()
      },
      (err) => {
        const code = refusalCode(err)
        if (isAppointment) {
          toast.error(code && (APPOINTMENT_REFUSALS as readonly string[]).includes(code) ? tRefusal(code) : t('moveFailed'))
          void qc.invalidateQueries({ queryKey: ['appointment-times'] })
        } else {
          toast.error(code && REFUSALS.includes(code) ? tRes(`refusal.${code}`) : t('moveFailed'))
          void qc.invalidateQueries({ queryKey: ['available-slots'] })
        }
      },
    )
  }

  return (
    <RouteSheet title={t(isAppointment ? 'moveAppointmentTitle' : 'moveTitle', { name: stop.tenantName })} subtitle={stop.branchName} onClose={onClose}>
      <div className="space-y-4" data-testid="move-booking">
        <p className="text-sm text-[var(--fg)]">{t('moveIntro', { from: dt.clock(booking.at), eta: formatClock(stop.arriveMin) })}</p>
        {mover.isLoading ? (
          <p className="py-4 text-center text-sm text-[var(--fg-muted)]">…</p>
        ) : slots.length === 0 ? (
          <p className="rounded-xl bg-[var(--warning-subtle)] px-3 py-2 text-sm text-[var(--warning-text)]" data-testid="move-no-slots">{t('moveNoSlots')}</p>
        ) : (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('moveNewTime')}>
            {slots.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={time === s}
                onClick={() => setTime(s)}
                className={cn(
                  'inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 text-sm',
                  time === s ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]' : 'border-[var(--border)] text-[var(--fg)]',
                )}
              >
                {dt.clock(s)}
                {s === suggested && <span className="text-xs opacity-80">· {t('atArrival')}</span>}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={!time || mover.isPending}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--accent)] text-base font-semibold text-[var(--accent-fg)] disabled:opacity-50"
        >
          {mover.isPending ? '…' : time ? t('moveTo', { time }) : t('moveNewTime')}
        </button>
      </div>
    </RouteSheet>
  )
}
