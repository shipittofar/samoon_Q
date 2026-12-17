import type { InputHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/utils'

interface PrefixInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix' | 'onChange' | 'dir'> {
  id: string
  label: string
  /** Fixed first part ("www.", "@"): shown, never typed or removed. */
  prefix: string
  icon?: ReactNode
  value: string
  onChange: (value: string) => void
}

/**
 * A field whose first part is fixed. The prefix sits in its own shaded box on
 * the left and the person types what comes after it; `value` holds only that
 * second part. Left to right in every language.
 */
export function PrefixInput({ id, label, prefix, icon, value, onChange, className, ...props }: PrefixInputProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[var(--fg)]">
        {label}
      </label>
      <div
        dir="ltr"
        className={cn(
          'flex items-stretch overflow-hidden rounded-xl border border-[var(--border-input)] bg-[var(--input-bg)] transition-shadow',
          'focus-within:border-[var(--focus-ring)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)]/40',
          className,
        )}
      >
        {/* The row is LTR on every page, but the build turns logical sides into
            physical ones by the page language: border-e would land on the left. */}
        <label
          htmlFor={id}
          id={`${id}-prefix`}
          aria-hidden="true"
          // eslint-disable-next-line samoon/logical-classes
          className="flex shrink-0 cursor-text select-none items-center gap-2 border-r border-[var(--border-input)] bg-[var(--bg-secondary)] px-3 text-sm font-medium text-[var(--fg-muted)]"
        >
          {icon}
          {prefix}
        </label>
        <input
          type="text"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          aria-label={label}
          aria-describedby={`${id}-prefix`}
          {...props}
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:outline-none"
        />
      </div>
    </div>
  )
}
