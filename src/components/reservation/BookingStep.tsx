'use client'

/**
 * One step of the booking page (day, guests, time, place). Only the step in
 * hand is open; a finished step folds into one line with what was chosen,
 * and the whole line opens it again. A step not reached yet shows only its
 * title.
 */
import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'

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

  if (state === 'waiting') {
    return (
      <section
        aria-labelledby={headingId}
        data-testid={testId}
        data-state={state}
        className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-dashed border-[var(--border)] px-4 py-2"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--card-hover)] text-xs font-semibold text-[var(--fg-subtle)]" aria-hidden="true">
          {index}
        </span>
        <h3 id={headingId} className="text-sm text-[var(--fg-subtle)]">{title}</h3>
      </section>
    )
  }

  if (state === 'done') {
    return (
      <section aria-labelledby={headingId} data-testid={testId} data-state={state}>
        <button
          type="button"
          onClick={onOpen}
          aria-label={t('changeAria', { step: title })}
          className="group flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-start transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--card-hover)]"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]" aria-hidden="true">
              <Check className="h-3.5 w-3.5" />
            </span>
            <span className="min-w-0">
              <span id={headingId} className="block text-xs text-[var(--fg-muted)]">{title}</span>
              <span className="block truncate text-sm font-semibold text-[var(--fg)]">{summary}</span>
            </span>
          </span>
          <span className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--accent-text)] group-hover:bg-[var(--accent-subtle)]" aria-hidden="true">
            {t('change')}
          </span>
        </button>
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
