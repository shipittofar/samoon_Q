'use client'

/**
 * The day for a booking: the next two weeks as a row of days (swiped on a
 * phone), and a calendar button for any later day up to the booking limit.
 */
import { useTranslations } from 'next-intl'
import { DateField } from '@/components/ui/DateField'
import { useDateTime } from '@/i18n/hooks'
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

  return (
    <div className="space-y-3">
      <div
        role="radiogroup"
        aria-label={t('date')}
        className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:[scrollbar-width:thin]"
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
