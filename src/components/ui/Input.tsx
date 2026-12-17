import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { latinText } from '@/lib/latin-input'
import { cn } from '@/utils'

const inputBase =
  'w-full rounded-xl border border-[var(--border-input)] bg-[var(--input-bg)] px-4 py-2.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40 focus:border-[var(--focus-ring)] disabled:opacity-50 disabled:cursor-not-allowed'

// ── Input ──────────────────────────────────────────────────────────────────────
export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  hint?: string
  leftIcon?: React.ReactNode
  rightIcon?: React.ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, hint, leftIcon, rightIcon, id, onChange, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-')
    const email = props.type === 'email'
    // Phone, email and site fields are left to right in every language: icon
    // on the left, value after it. Physical sides, as ps/start follow the page.
    const latin = email || props.type === 'tel' || props.inputMode === 'tel' || props.type === 'url'
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-sm font-medium text-[var(--fg)]">
            {label}
            {props.required && <span className="text-[var(--danger)] ms-1"aria-hidden="true">*</span>}
          </label>
        )}
        <div className="relative">
          {leftIcon && (
            // eslint-disable-next-line samoon/logical-classes
            <span className={cn('absolute top-1/2 -translate-y-1/2 text-[var(--fg-muted)]', latin ? 'left-3' : 'start-3')}>
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            // eslint-disable-next-line samoon/logical-classes
            className={cn(inputBase, leftIcon && (latin ? 'pl-10' : 'ps-10'), rightIcon && (latin ? 'pr-10' : 'pe-10'), error && 'border-[var(--danger)] focus:border-[var(--danger)] focus:ring-[var(--danger)]/40', className)}
            aria-invalid={!!error}
            aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
            onChange={
              email && onChange
                ? (e) => {
                    // Emails are Latin: other letters are not taken.
                    const clean = latinText(e.target.value)
                    if (clean !== e.target.value) e.target.value = clean
                    onChange(e)
                  }
                : onChange
            }
            {...props}
          />
          {rightIcon && (
            // eslint-disable-next-line samoon/logical-classes
            <span className={cn('absolute top-1/2 -translate-y-1/2 text-[var(--fg-muted)]', latin ? 'right-3' : 'end-3')}>
              {rightIcon}
            </span>
          )}
        </div>
        {error && (
          <p id={`${inputId}-error`} className="text-xs text-[var(--danger-text)] flex items-center gap-1">
            <span>⚠</span> {error}
          </p>
        )}
        {hint && !error && (
          <p id={`${inputId}-hint`} className="text-xs text-[var(--fg-muted)]">{hint}</p>
        )}
      </div>
    )
  },
)
Input.displayName = 'Input'

// ── Textarea ───────────────────────────────────────────────────────────────────
export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  error?: string
  hint?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, hint, id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-')
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-sm font-medium text-[var(--fg)]">
            {label}
            {props.required && <span className="text-[var(--danger)] ms-1"aria-hidden="true">*</span>}
          </label>
        )}
        <textarea
          ref={ref}
          id={inputId}
          rows={4}
          className={cn(inputBase, 'resize-none', error && 'border-[var(--danger)] focus:border-[var(--danger)] focus:ring-[var(--danger)]/40', className)}
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          {...props}
        />
        {error && <p id={`${inputId}-error`} className="text-xs text-[var(--danger-text)]">⚠ {error}</p>}
        {hint && !error && <p id={`${inputId}-hint`} className="text-xs text-[var(--fg-muted)]">{hint}</p>}
      </div>
    )
  },
)
Textarea.displayName = 'Textarea'

// ── Select ─────────────────────────────────────────────────────────────────────
export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  error?: string
  options: { value: string; label: string; disabled?: boolean }[]
  placeholder?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, options, placeholder, id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-')
    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-sm font-medium text-[var(--fg)]">
            {label}
            {props.required && <span className="text-[var(--danger)] ms-1"aria-hidden="true">*</span>}
          </label>
        )}
        <select
          ref={ref}
          id={inputId}
          className={cn(inputBase, 'appearance-none cursor-pointer', error && 'border-[var(--danger)]', className)}
          {...props}
        >
          {placeholder && <option value=""disabled>{placeholder}</option>}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        {error && <p className="text-xs text-[var(--danger-text)]">⚠ {error}</p>}
      </div>
    )
  },
)
Select.displayName = 'Select'

// ── Checkbox ───────────────────────────────────────────────────────────────────
export interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, id, ...props }, ref) => {
    const inputId = id || `checkbox-${Math.random().toString(36).slice(2)}`
    return (
      <label htmlFor={inputId} className="flex items-center gap-2.5 cursor-pointer group">
        <input
          ref={ref}
          type="checkbox"
          id={inputId}
          className={cn('h-4 w-4 rounded border-[var(--border-input)] accent-[var(--accent)] cursor-pointer', className)}
          {...props}
        />
        {label && <span className="text-sm text-[var(--fg)] group-hover:text-[var(--fg-muted)] transition-colors">{label}</span>}
      </label>
    )
  },
)
Checkbox.displayName = 'Checkbox'
