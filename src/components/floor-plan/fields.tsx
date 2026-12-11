'use client'

/** Inputs of the floor plan inspector: they commit on Enter or leaving the
 * field, so typing "120" is one undo step, not three. */
import { useEffect, useId, useState, type ReactNode } from 'react'
import { cn } from '@/utils'

const box = 'h-9 w-full rounded-lg border border-[var(--border-input)] bg-[var(--input-bg,var(--card))] px-2.5 text-sm text-[var(--fg)] disabled:opacity-60'

export function Field({ label, children, error, htmlFor }: { label: string; children: ReactNode; error?: string; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs font-medium text-[var(--fg-muted)]">{label}</label>
      {children}
      {error && <p className="text-xs text-[var(--danger-text)]" role="alert">{error}</p>}
    </div>
  )
}

export function TextField({ label, value, onCommit, disabled, error, maxLength, dirLtr }: {
  label: string; value: string; onCommit: (v: string) => void; disabled?: boolean; error?: string; maxLength?: number; dirLtr?: boolean
}) {
  const id = useId()
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const commit = () => {
    if (text !== value) onCommit(text)
  }
  return (
    <Field label={label} error={error} htmlFor={id}>
      <input
        id={id} className={cn(box, error && 'border-[var(--danger)]')} value={text} disabled={disabled} maxLength={maxLength}
        dir={dirLtr ? 'ltr' : undefined} aria-invalid={!!error}
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setText(value)
        }}
      />
    </Field>
  )
}

export function NumberField({ label, value, onCommit, min, max, step = 1, disabled, scale = 1, suffix }: {
  label: string; value: number; onCommit: (v: number) => void; min: number; max: number; step?: number; disabled?: boolean
  /** Shown value = stored / scale (e.g. 100 to show centimetres as metres). */
  scale?: number; suffix?: string
}) {
  const id = useId()
  const shown = String(+(value / scale).toFixed(2))
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])
  const commit = () => {
    const n = Number(text.replace(',', '.'))
    if (!Number.isFinite(n)) return setText(shown)
    const stored = Math.min(max, Math.max(min, Math.round(n * scale)))
    setText(String(+(stored / scale).toFixed(2)))
    if (stored !== value) onCommit(stored)
  }
  return (
    <Field label={suffix ? `${label} (${suffix})` : label} htmlFor={id}>
      <input
        id={id} className={box} inputMode="decimal" dir="ltr" value={text} disabled={disabled}
        type="number" min={min / scale} max={max / scale} step={step}
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setText(shown)
        }}
      />
    </Field>
  )
}

export function SelectField<T extends string>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; disabled?: boolean
}) {
  const id = useId()
  return (
    <Field label={label} htmlFor={id}>
      <select id={id} className={box} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  )
}

export function CheckField({ label, checked, onChange, disabled, hint }: {
  label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string
}) {
  return (
    <label className="flex items-start gap-2 text-sm text-[var(--fg)]">
      <input type="checkbox" className="mt-0.5 h-4 w-4 rounded" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="block text-xs text-[var(--fg-muted)]">{hint}</span>}
      </span>
    </label>
  )
}
