'use client'

/** Small form pieces of the business edit page. */
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { X } from 'lucide-react'
import { Card, Ltr } from '@/components/ui'
import { cn } from '@/utils'

export function SettingsCard({ title, hint, action, children }: {
  title: string
  hint?: ReactNode
  action?: ReactNode
  children?: ReactNode
}) {
  const id = useId()
  return (
    <Card padding="none" role="group" aria-labelledby={id} className="p-4 sm:p-6">
      <div className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-2', children ? 'mb-5' : undefined)}>
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold text-[var(--fg)]">{title}</h2>
          {hint && <p className="mt-1 max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  )
}

/** A whole row that switches one thing on or off. */
export function ToggleCard({ label, hint, checked, onChange }: {
  label: string
  hint?: string
  checked: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <label
      className={cn(
        'flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors',
        'focus-within:ring-2 focus-within:ring-[var(--focus-ring)]',
        checked ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)]' : 'border-[var(--border)] hover:bg-[var(--card-hover)]',
      )}
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-[var(--fg)]">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-[var(--fg-muted)]">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]')}
      >
        <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', checked ? 'start-[1.375rem]' : 'start-0.5')} />
      </span>
    </label>
  )
}

export interface ChoiceOption {
  value: string
  label: ReactNode
  style?: React.CSSProperties
}

/** One choice out of a few, shown as a wrapping row of buttons. */
export function ChoiceRow({ legend, hideLegend, value, options, onChange }: {
  legend: ReactNode
  hideLegend?: boolean
  value: string
  options: ChoiceOption[]
  onChange: (value: string) => void
}) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className={hideLegend ? 'sr-only' : 'mb-1.5 text-sm font-medium text-[var(--fg)]'}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            style={option.style}
            className={cn(
              'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm transition-colors',
              'focus-within:ring-2 focus-within:ring-[var(--focus-ring)]',
              option.value === value
                ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] font-medium text-[var(--accent-text)]'
                : 'border-[var(--border)] text-[var(--fg-secondary)] hover:bg-[var(--card-hover)]',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Splits on Latin, Persian and Chinese commas. */
export function splitTags(text: string): string[] {
  return text.split(/[,،，]/).map((tag) => tag.trim()).filter(Boolean)
}

export function TagInput({ id, label, hint, value, onChange }: {
  id: string
  label: string
  hint: string
  value: string[]
  onChange: (tags: string[]) => void
}) {
  const t = useTranslations('console.businessEdit')
  const [text, setText] = useState('')

  function add(raw: string) {
    const next = splitTags(raw).filter((tag, i, all) => all.indexOf(tag) === i && !value.includes(tag))
    if (next.length > 0) onChange([...value, ...next])
    setText('')
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    // Enter also confirms a word in an input method editor.
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') {
      e.preventDefault()
      add(text)
    } else if (e.key === 'Backspace' && !text && value.length > 0) {
      onChange(value.slice(0, -1))
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[var(--fg)]">{label}</label>
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-input)] bg-[var(--input-bg)] px-2 py-1.5 focus-within:border-[var(--focus-ring)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)]/40">
        {value.map((tag) => (
          <span key={tag} className="inline-flex max-w-full items-center gap-1 rounded-lg bg-[var(--card-hover)] ps-2.5 text-sm text-[var(--fg)]">
            <span className="truncate">{tag}</span>
            <button
              type="button"
              onClick={() => onChange(value.filter((other) => other !== tag))}
              aria-label={t('discover.removeTag', { tag })}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--fg-muted)] hover:text-[var(--danger-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={text}
          aria-describedby={`${id}-hint`}
          onChange={(e) => (/[,،，]/.test(e.target.value) ? add(e.target.value) : setText(e.target.value))}
          onKeyDown={onKeyDown}
          onBlur={() => add(text)}
          className="min-w-24 flex-1 bg-transparent px-2 py-1 text-sm text-[var(--fg)] outline-none"
        />
      </div>
      <p id={`${id}-hint`} className="text-xs text-[var(--fg-muted)]">{hint}</p>
    </div>
  )
}

/** A value that was fixed at registration: shown, not offered as an input. */
export function FixedValue({ label, value, ltr = false }: { label: string; value: string; ltr?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl bg-[var(--card-hover)] px-4 py-3">
      <dt className="text-xs text-[var(--fg-muted)]">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-[var(--fg)]">{ltr ? <Ltr>{value}</Ltr> : value}</dd>
    </div>
  )
}
