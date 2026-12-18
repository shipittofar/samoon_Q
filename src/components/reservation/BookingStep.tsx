'use client'

/**
 * One step of the booking page (day, guests, time, place). Only the step in
 * hand is open; a finished step folds into one line with what was chosen and
 * a "Change" button, and a step not reached yet shows only its title.
 */
import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'
import { cn } from '@/utils'

export type StepState = 'open' | 'done' | 'waiting'

export function BookingStep({ index, title, state, summary, onOpen, children, testId }: {
  index: number
  title: string
  state: StepState
  /** What was chosen, shown when the step is folded. */
  summary?: ReactNode
  onOpen: () => void
  children: ReactNode
  testId?: string
}) {
  const t = useTranslations('reservation.steps')
  const headingId = `booking-step-${index}`

  if (state !== 'open') {
    const done = state === 'done'
    return (
      <section
        aria-labelledby={headingId}
        data-testid={testId}
        data-state={state}
        className={cn(
          'flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border px-4 py-2',
          done ? 'border-[var(--border)] bg-[var(--card)]' : 'border-dashed border-[var(--border)] bg-transparent',
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
              done ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'bg-[var(--card-hover)] text-[var(--fg-subtle)]',
            )}
            aria-hidden="true"
          >
            {done ? <Check className="h-3.5 w-3.5" /> : index}
          </span>
          <div className="min-w-0">
            <h3 id={headingId} className={cn('text-xs', done ? 'text-[var(--fg-muted)]' : 'text-sm text-[var(--fg-subtle)]')}>{title}</h3>
            {done && <p className="truncate text-sm font-semibold text-[var(--fg)]">{summary}</p>}
          </div>
        </div>
        {done && (
          <button
            type="button"
            onClick={onOpen}
            className="min-h-[36px] shrink-0 rounded-lg px-3 text-sm font-medium text-[var(--accent-text)] hover:bg-[var(--accent-subtle)]"
            aria-label={t('changeAria', { step: title })}
          >
            {t('change')}
          </button>
        )}
      </section>
    )
  }

  return (
    <section
      aria-labelledby={headingId}
      data-testid={testId}
      data-state="open"
      className="rounded-2xl border border-[var(--accent-border)] bg-[var(--card)] p-4 shadow-sm sm:p-5"
    >
      <h3 id={headingId} className="mb-3 flex items-center gap-3 text-base font-semibold text-[var(--fg)]">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-subtle)] text-xs font-semibold text-[var(--accent-text)]" aria-hidden="true">
          {index}
        </span>
        {title}
      </h3>
      {children}
    </section>
  )
}
