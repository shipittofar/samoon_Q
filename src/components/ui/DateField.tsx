'use client'

/**
 * Date picker in the viewer's calendar — Persian (Shamsi) for fa, Gregorian
 * for the rest — replacing the browser's own `<input type="date">`, which is
 * always Gregorian. The value is still a Gregorian `YYYY-MM-DD` string, so
 * forms and the API do not change.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslations } from 'next-intl'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useDateTime, useDirection } from '@/i18n/hooks'
import {
  addDays,
  calendarOf,
  dayNumberLabel,
  daysOfMonth,
  isIsoDay,
  monthGrid,
  monthLabel,
  monthStart,
  shiftMonth,
  weekStartOf,
  weekdayNames,
} from '@/lib/calendar-month'
import { branchTimeZone, todayIn, wallClockIn } from '@/lib/datetime'
import { cn } from '@/utils'

/** About how tall the open calendar is (px), to decide whether it fits below the field. */
const POPUP_HEIGHT = 360

const triggerBase =
  'w-full flex items-center gap-2 rounded-xl border border-[var(--border-input)] bg-[var(--input-bg)] px-4 py-2.5 text-sm text-[var(--fg)] text-start transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40 focus:border-[var(--focus-ring)] disabled:opacity-50 disabled:cursor-not-allowed'

export interface DateFieldProps {
  /** Gregorian `YYYY-MM-DD`, or '' for no date. */
  value: string
  onChange: (value: string) => void
  label?: string
  id?: string
  min?: string
  max?: string
  /** Required fields get no Clear button. */
  required?: boolean
  disabled?: boolean
  placeholder?: string
  error?: string
  /** Classes for the field button (size, border) — the calendar keeps its own look. */
  className?: string
  'aria-label'?: string
}

export function DateField({
  value,
  onChange,
  label,
  id,
  min,
  max,
  required,
  disabled,
  placeholder,
  error,
  className,
  'aria-label': ariaLabel,
}: DateFieldProps) {
  const t = useTranslations('datePicker')
  const dt = useDateTime()
  const { isRTL } = useDirection()
  const autoId = useId()
  const fieldId = id ?? `date-${autoId}`
  const popupId = `${fieldId}-calendar`

  const calendar = useMemo(() => calendarOf(dt.locale), [dt.locale])
  const weekStart = useMemo(() => weekStartOf(dt.locale), [dt.locale])
  const weekdays = useMemo(() => weekdayNames(dt.locale, weekStart, 'narrow'), [dt.locale, weekStart])
  const weekdaysLong = useMemo(() => weekdayNames(dt.locale, weekStart, 'short'), [dt.locale, weekStart])

  const [open, setOpen] = useState(false)
  // Open upward when the screen has no room for the calendar below the field.
  const [above, setAbove] = useState(false)
  const [focus, setFocus] = useState('')
  const popupRef = useRef<HTMLDivElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const moveFocusRef = useRef(false)

  const selected = isIsoDay(value) ? value : ''
  const outOfRange = (d: string) => (!!min && d < min) || (!!max && d > max)
  const clamp = (d: string) => (min && d < min ? min : max && d > max ? max : d)

  const openCalendar = () => {
    if (disabled) return
    setFocus(selected || clamp(dt.today()))
    moveFocusRef.current = true
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      const below = window.innerHeight - rect.bottom
      setAbove(below < POPUP_HEIGHT && rect.top > below)
    }
    setOpen(true)
  }

  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }

  const pick = (d: string) => {
    if (outOfRange(d)) return
    onChange(d)
    close()
  }

  // Keyboard moves put focus on the newly focused day.
  useEffect(() => {
    if (!open || !moveFocusRef.current) return
    moveFocusRef.current = false
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus()
  }, [open, focus])

  // Whatever is left of the calendar off screen scrolls into view, so it is never hidden below the page.
  useEffect(() => {
    if (!open) return
    popupRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [open])

  // Click outside closes without stealing focus.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) close(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const view = focus ? monthStart(focus, calendar) : ''
  const weeks = useMemo(() => (view ? monthGrid(view, calendar, weekStart) : []), [view, calendar, weekStart])

  const moveTo = (d: string) => {
    moveFocusRef.current = true
    setFocus(d)
  }

  const shiftByMonths = (delta: number) => {
    const target = shiftMonth(focus, calendar, delta)
    const days = daysOfMonth(target, calendar)
    const dayIndex = Math.min(daysOfMonth(focus, calendar).indexOf(focus), days.length - 1)
    return days[Math.max(0, dayIndex)]
  }

  const onGridKey = (e: KeyboardEvent) => {
    const forward = isRTL ? 'ArrowLeft' : 'ArrowRight'
    const back = isRTL ? 'ArrowRight' : 'ArrowLeft'
    let next: string | null = null
    if (e.key === forward) next = addDays(focus, 1)
    else if (e.key === back) next = addDays(focus, -1)
    else if (e.key === 'ArrowDown') next = addDays(focus, 7)
    else if (e.key === 'ArrowUp') next = addDays(focus, -7)
    else if (e.key === 'PageDown') next = shiftByMonths(1)
    else if (e.key === 'PageUp') next = shiftByMonths(-1)
    else if (e.key === 'Home') next = monthStart(focus, calendar)
    else if (e.key === 'End') next = daysOfMonth(focus, calendar).at(-1) ?? focus
    if (next) {
      e.preventDefault()
      moveTo(next)
    }
  }

  const today = dt.today()
  const triggerText = selected ? dt.day(selected, 'date') : placeholder ?? t('chooseDate')

  return (
    <div className="flex flex-col gap-1.5" ref={wrapperRef}>
      {label && (
        <label htmlFor={fieldId} className="text-sm font-medium text-[var(--fg)]">
          {label}
          {required && <span className="text-[var(--danger)] ms-1" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="relative">
        <button
          ref={triggerRef}
          id={fieldId}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel ? `${ariaLabel}${selected ? `: ${triggerText}` : ''}` : undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popupId : undefined}
          aria-invalid={!!error}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          onClick={() => (open ? close() : openCalendar())}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && !open) {
              e.preventDefault()
              openCalendar()
            }
          }}
          className={cn(triggerBase, error && 'border-[var(--danger)]', className)}
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
          <span className={cn('flex-1 truncate', !selected && 'text-[var(--fg-subtle)]')}>{triggerText}</span>
        </button>

        {open && view && (
          <div
            id={popupId}
            ref={popupRef}
            role="dialog"
            aria-modal="false"
            aria-label={label ?? ariaLabel ?? t('chooseDate')}
            className={cn('absolute start-0 z-50 w-72 max-w-[calc(100vw-2rem)] scroll-mb-36 scroll-mt-20 rounded-xl lg:scroll-mb-4', above ? 'bottom-full mb-1' : 'top-full mt-1', 'border border-[var(--border)] bg-[var(--card)] p-3 shadow-xl')}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation()
                close()
              }
            }}
          >
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                className="rounded-lg p-1.5 hover:bg-[var(--card-hover)]"
                onClick={() => setFocus(shiftMonth(focus, calendar, -1))}
                aria-label={t('previousMonth')}
              >
                <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </button>
              <span className="text-sm font-semibold text-[var(--fg)]" aria-live="polite">
                {monthLabel(view, dt.locale)}
              </span>
              <button
                type="button"
                className="rounded-lg p-1.5 hover:bg-[var(--card-hover)]"
                onClick={() => setFocus(shiftMonth(focus, calendar, 1))}
                aria-label={t('nextMonth')}
              >
                <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>

            <div role="grid" ref={gridRef} onKeyDown={onGridKey} aria-label={monthLabel(view, dt.locale)}>
              <div role="row" className="grid grid-cols-7">
                {weekdays.map((name, i) => (
                  <span
                    key={i}
                    role="columnheader"
                    aria-label={weekdaysLong[i]}
                    className="py-1 text-center text-xs text-[var(--fg-muted)]"
                  >
                    {name}
                  </span>
                ))}
              </div>
              {weeks.map((week, w) => (
                <div role="row" key={w} className="grid grid-cols-7">
                  {week.map((d, i) =>
                    d ? (
                      <span role="gridcell" key={d} aria-selected={d === selected}>
                        <button
                          type="button"
                          data-day={d}
                          tabIndex={d === focus ? 0 : -1}
                          disabled={outOfRange(d)}
                          aria-label={dt.day(d, 'dateFull')}
                          aria-current={d === today ? 'date' : undefined}
                          onClick={() => pick(d)}
                          onFocus={() => d !== focus && setFocus(d)}
                          className={cn(
                            'h-9 w-full rounded-lg text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                            d === selected
                              ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-semibold'
                              : 'text-[var(--fg)] hover:bg-[var(--card-hover)]',
                            d === today && d !== selected && 'ring-1 ring-[var(--accent)]',
                            'disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent',
                          )}
                        >
                          {dayNumberLabel(d, dt.locale)}
                        </button>
                      </span>
                    ) : (
                      <span role="gridcell" key={`empty-${i}`} />
                    ),
                  )}
                </div>
              ))}
            </div>

            <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-2">
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--card-hover)] disabled:opacity-40"
                disabled={outOfRange(today)}
                onClick={() => pick(today)}
              >
                {t('today')}
              </button>
              {!required && selected && (
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--fg-muted)] hover:bg-[var(--card-hover)]"
                  onClick={() => {
                    onChange('')
                    close()
                  }}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  {t('clear')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {error && (
        <p id={`${fieldId}-error`} className="text-xs text-[var(--danger-text)] flex items-center gap-1">
          <span>⚠</span> {error}
        </p>
      )}
    </div>
  )
}

export interface DateTimeFieldProps extends Omit<DateFieldProps, 'value' | 'onChange' | 'min' | 'max'> {
  /** `YYYY-MM-DDTHH:MM` (what `<input type="datetime-local">` used), or '' for none. */
  value: string
  onChange: (value: string) => void
  /** Adds "Today" and "Now" buttons beside the label. */
  quickPicks?: boolean
  /** Whose clock "Today" and "Now" read: a branch's zone, else the platform's — never the device's. */
  quickPickZone?: string
}

/** A day from the calendar plus a wall-clock time. */
export function DateTimeField({
  value,
  onChange,
  label,
  id,
  disabled,
  required,
  quickPicks,
  quickPickZone,
  ...rest
}: DateTimeFieldProps) {
  const t = useTranslations('datePicker')
  const autoId = useId()
  const fieldId = id ?? `datetime-${autoId}`
  const [day = '', clock = ''] = value ? value.split('T') : []
  const time = clock.slice(0, 5)
  const zone = branchTimeZone(quickPickZone)
  const pickToday = () => onChange(`${todayIn(zone)}T00:00`)
  const pickNow = () => {
    const wall = wallClockIn(zone)
    const pad = (n: number) => String(n).padStart(2, '0')
    onChange(`${wall.date}T${pad(Math.floor(wall.minutes / 60))}:${pad(wall.minutes % 60)}`)
  }
  const quickButton =
    'rounded-lg border border-[var(--border-input)] px-2.5 py-0.5 text-xs font-medium text-[var(--fg)] hover:bg-[var(--card-hover)] disabled:opacity-50'
  return (
    <div className="flex flex-col gap-1.5">
      {(label || quickPicks) && (
        <div className="flex min-h-7 items-center justify-between gap-2">
          {label ? (
            <label htmlFor={fieldId} className="text-sm font-medium text-[var(--fg)]">
              {label}
              {required && <span className="text-[var(--danger)] ms-1" aria-hidden="true">*</span>}
            </label>
          ) : (
            <span />
          )}
          {quickPicks && (
            <span className="flex gap-1.5">
              <button type="button" className={quickButton} disabled={disabled} onClick={pickToday}>
                {t('today')}
              </button>
              <button type="button" className={quickButton} disabled={disabled} onClick={pickNow}>
                {t('now')}
              </button>
            </span>
          )}
        </div>
      )}
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <DateField
            {...rest}
            id={fieldId}
            value={day}
            required={required}
            disabled={disabled}
            onChange={(d) => onChange(d ? `${d}T${time || '00:00'}` : '')}
          />
        </div>
        <input
          type="time"
          dir="ltr"
          aria-label={t('time')}
          disabled={disabled || !day}
          value={time}
          onChange={(e) => day && onChange(`${day}T${e.target.value || '00:00'}`)}
          className="w-28 rounded-xl border border-[var(--border-input)] bg-[var(--input-bg)] px-3 py-2.5 text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40 disabled:opacity-50"
        />
      </div>
    </div>
  )
}
