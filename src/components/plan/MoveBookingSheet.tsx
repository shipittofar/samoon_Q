'use client'

/**
 * Screen 9: running late for a table booked from the route. Offers today's
 * free times from the new arrival on and moves the same reservation (the
 * business is told); the stop is pinned to the new time.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import { useAvailableSlots, useRescheduleReservation } from '@/hooks'
import { useDayPlanStore, type StopBooking } from '@/stores/day-plan-store'
import { localDay, slotForArrival } from '@/lib/planner/stop-booking'
import { formatClock, parseClock } from '@/lib/planner/plan'
import { RouteSheet } from './RouteSheet'
import type { SheetStop } from './ReserveSheet'
import { cn } from '@/utils'

const REFUSALS = ['reservation_time_unavailable', 'reservation_already_booked', 'reservations_disabled']

export function MoveBookingSheet({ stop, booking, onClose }: { stop: SheetStop; booking: StopBooking; onClose: () => void }) {
  const t = useTranslations('planner')
  const tRes = useTranslations('reservation')
  const qc = useQueryClient()
  const updateBooking = useDayPlanStore((s) => s.updateBooking)
  const updateTask = useDayPlanStore((s) => s.updateTask)
  const day = useMemo(() => localDay(), [])
  const { data, isLoading } = useAvailableSlots(day, stop.branchId, booking.guests ?? 2)
  // Only times the customer can still reach.
  const slots = useMemo(() => (data ?? []).filter((s) => (parseClock(s) ?? 0) >= stop.arriveMin - 5).sort(), [data, stop.arriveMin])
  const suggested = slotForArrival(slots, stop.arriveMin)
  const [time, setTime] = useState<string | null>(null)
  useEffect(() => setTime((cur) => (cur && slots.includes(cur) ? cur : suggested)), [slots, suggested])
  const { mutate, isPending } = useRescheduleReservation()

  const submit = () => {
    if (!time || !booking.id) return
    mutate(
      { id: booking.id, time },
      {
        onSuccess: (res) => {
          const at = res.time?.slice(0, 5) || time
          updateBooking(stop.taskId, booking.ref, { at, status: res.status ?? booking.status })
          updateTask(stop.taskId, { at })
          toast.success(t('movedToast', { time: at }))
          onClose()
        },
        onError: (err) => {
          const code = (err as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code
          toast.error(code && REFUSALS.includes(code) ? tRes(`refusal.${code}`) : t('moveFailed'))
          void qc.invalidateQueries({ queryKey: ['available-slots'] })
        },
      },
    )
  }

  return (
    <RouteSheet title={t('moveTitle', { name: stop.tenantName })} subtitle={stop.branchName} onClose={onClose}>
      <div className="space-y-4" data-testid="move-booking">
        <p className="text-sm text-[var(--fg)]">{t('moveIntro', { from: booking.at, eta: formatClock(stop.arriveMin) })}</p>
        {isLoading ? (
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
                {s}
                {s === suggested && <span className="text-xs opacity-80">· {t('atArrival')}</span>}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={!time || isPending}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--accent)] text-base font-semibold text-[var(--accent-fg)] disabled:opacity-50"
        >
          {isPending ? '…' : time ? t('moveTo', { time }) : t('moveNewTime')}
        </button>
      </div>
    </RouteSheet>
  )
}
