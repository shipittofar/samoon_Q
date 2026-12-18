'use client'

/**
 * The times of one day on the booking page. Booked and passed times stay in
 * view, crossed out and disabled, so a guest sees the day is busy rather than
 * wondering where 19:00 went. Times are grouped by part of the day (breakfast,
 * lunch, afternoon, dinner), each row with how many are still free, so a long
 * day reads as a few short rows instead of one train of times.
 */
import { useTranslations } from 'next-intl'
import { slotsByPeriod, type DaySlot } from '@/lib/reservation-slots'
import { cn } from '@/utils'
import { useDateTime } from '@/i18n/hooks'

export function ReservationSlotPicker({
  slots,
  selected,
  onSelect,
}: {
  slots: DaySlot[]
  selected: string
  onSelect: (time: string) => void
}) {
  const t = useTranslations('reservation')
  const dt = useDateTime()
  const anyFull = slots.some((s) => s.status === 'full')
  return (
    <>
      <div className="space-y-3" data-testid="reservation-slots">
        {slotsByPeriod(slots).map(({ period, slots: group }) => {
          const free = group.filter((s) => s.status === 'available').length
          return (
            <div key={period} role="group" aria-label={t(`periods.${period}`)} className="sm:flex sm:items-start sm:gap-3">
              <p className="mb-1.5 flex items-baseline gap-1.5 text-xs font-medium text-[var(--fg-muted)] sm:mb-0 sm:w-24 sm:shrink-0 sm:pt-2">
                <span className="text-[var(--fg)]">{t(`periods.${period}`)}</span>
                <span>{free ? t('freeTimes', { count: free }) : t('noFreeTimes')}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {group.map(({ time, status }) => {
                  const taken = status !== 'available'
                  const label = status === 'full' ? 'slotTaken' : 'slotPast'
                  return (
                    <button
                      key={time}
                      type="button"
                      dir="ltr"
                      disabled={taken}
                      aria-pressed={taken ? undefined : selected === time}
                      aria-label={taken ? t(`${label}Aria`, { time: dt.clock(time) }) : undefined}
                      title={taken ? t(label) : undefined}
                      onClick={() => onSelect(time)}
                      className={cn(
                        'h-9 min-w-[4.5rem] px-3 rounded-xl border-2 text-sm font-medium transition-all',
                        taken
                          ? 'border-dashed border-[var(--border)] text-[var(--fg-subtle)] line-through opacity-60 cursor-not-allowed'
                          : selected === time
                            ? 'border-[var(--accent-border)] bg-[var(--accent)] text-[var(--accent-fg)] shadow-lg shadow-[var(--accent)]/30'
                            : 'border-[var(--border)] text-[var(--fg-muted)] hover:border-[var(--accent-border)]/50',
                      )}
                    >
                      {dt.clock(time)}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
      {anyFull && <p className="mt-2 text-xs text-[var(--fg-muted)]">{t('slotTakenLegend')}</p>}
    </>
  )
}
