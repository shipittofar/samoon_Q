'use client'

/**
 * The day for a booking: the next two weeks as a row of days, and a calendar
 * button for any later day up to the booking limit. The row has no scrollbar:
 * it is swiped on a phone, and on a wide screen arrow buttons at its ends
 * move it (each shows only while there is more that way).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DateField } from '@/components/ui/DateField'
import { useDateTime, useDirection } from '@/i18n/hooks'
import { addDays } from '@/lib/calendar-month'
import { cn } from '@/utils'

const STRIP_DAYS = 14

export function DayStrip({ today, value, maxDays, onChange }: {
  /** Today on the branch's calendar. */
  today: string
  value: string
  maxDays: number
  onChange: (day: string) => void
}) {
  const t = useTranslations('reservation')
  const dt = useDateTime()
  const days = Array.from({ length: STRIP_DAYS }, (_, i) => addDays(today, i))
  const later = !!value && !days.includes(value)
  const { isRTL } = useDirection()
  const row = useRef<HTMLDivElement>(null)
  // How far the row can still move back (towards today) and on (towards later days).
  const [room, setRoom] = useState({ back: false, on: false })

  const measure = useCallback(() => {
    const el = row.current
    if (!el) return
    // scrollLeft is 0 at the start and negative going on in a right-to-left row.
    const done = Math.abs(el.scrollLeft)
    setRoom({ back: done > 4, on: done + el.clientWidth < el.scrollWidth - 4 })
  }, [])
  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])

  const move = (towardsLater: boolean) => {
    const el = row.current
    if (!el) return
    const by = el.clientWidth * 0.7 * (towardsLater ? 1 : -1) * (isRTL ? -1 : 1)
    el.scrollBy({ left: by, behavior: 'smooth' })
  }
  const arrow = (towardsLater: boolean) => {
    // Later days lie to the end side: left in right-to-left, right otherwise.
    const pointsLeft = towardsLater === isRTL
    const Icon = pointsLeft ? ChevronLeft : ChevronRight
    return (
      <button
        type="button"
        onClick={() => move(towardsLater)}
        aria-label={t(towardsLater ? 'laterDays' : 'earlierDays')}
        className={cn(
          'absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] shadow-md hover:bg-[var(--card-hover)] lg:flex',
          towardsLater ? '-end-2' : '-start-2',
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
    )
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        {room.back && arrow(false)}
        {room.on && arrow(true)}
        <div
          ref={row}
          onScroll={measure}
          role="radiogroup"
          aria-label={t('date')}
          className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          data-testid="day-strip"
        >
          {days.map((day, i) => {
            const on = day === value
            const name = i === 0 ? t('today') : i === 1 ? t('tomorrow') : dt.day(day, 'weekdayDay')
            return (
              <button
                key={day}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={dt.day(day, 'dateFull')}
                onClick={() => onChange(day)}
                className={cn(
                  'flex min-h-[56px] min-w-[72px] shrink-0 snap-start flex-col items-center justify-center rounded-xl border-2 px-2 text-sm transition-colors',
                  on
                    ? 'border-[var(--accent-border)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border)] text-[var(--fg)] hover:border-[var(--accent-border)]/60',
                )}
              >
                <span className="font-semibold">{name}</span>
                {i < 2 && <span className={cn('text-xs', on ? 'opacity-90' : 'text-[var(--fg-muted)]')}>{dt.day(day, 'weekdayDay')}</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="max-w-xs">
        <DateField
          id="reservation-date"
          aria-label={t('otherDay')}
          placeholder={t('otherDay')}
          value={later ? value : ''}
          min={today}
          max={addDays(today, maxDays)}
          onChange={onChange}
          className={cn('h-10', later ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)]' : 'border-[var(--border)]')}
        />
      </div>
    </div>
  )
}
