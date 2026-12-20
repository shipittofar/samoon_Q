'use client'

/**
 * SearchSelect — pick one value from a list, with a search box. Nothing is
 * typed into the value itself: typing only filters the list (and, with
 * `loadMore`, asks for more matches, e.g. places from the map server).
 *
 * MultiSearchSelect — the same list for several values (chips, in order).
 *
 * Used for every country and city field on the platform.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Check, ChevronDown, Loader2, Plus, Search, X } from 'lucide-react'
import { cn } from '@/utils'

export interface SearchOption {
  value: string
  label: string
  /** Second line, e.g. province and country. */
  hint?: string
  icon?: ReactNode
  /** Other words that find this option (other languages, codes). */
  terms?: string[]
  /** Heading the option sits under ("Pinned", "From the map"). */
  group?: string
}

/** Case, spacing, ZWNJ, accents and Arabic/Persian letter forms don't matter. */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/‌/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function matches(option: SearchOption, query: string): boolean {
  if (!query) return true
  return [option.label, option.value, option.hint ?? '', ...(option.terms ?? [])].some((t) => normalizeSearch(t).includes(query))
}

const LOAD_DELAY_MS = 400

interface ListProps {
  listId: string
  options: SearchOption[]
  selected: (value: string) => boolean
  onPick: (option: SearchOption) => void
  onClose: () => void
  loadMore?: (query: string) => Promise<SearchOption[]>
  loadMoreGroup?: string
  searchPlaceholder?: string
}

/** The search box and the list, shown under the trigger. */
function OptionList({ listId, options, selected, onPick, onClose, loadMore, loadMoreGroup, searchPlaceholder }: ListProps) {
  const t = useTranslations('searchSelect')
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const [more, setMore] = useState<SearchOption[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const q = normalizeSearch(query)
  const local = useMemo(() => options.filter((o) => matches(o, q)), [options, q])

  useEffect(() => {
    setMore([])
    setFailed(false)
    if (!loadMore || q.length < 2) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    const timer = window.setTimeout(() => {
      loadMore(query.trim())
        .then((found) => {
          if (cancelled) return
          const known = new Set(options.map((o) => normalizeSearch(o.value)))
          setMore(found.filter((o) => !known.has(normalizeSearch(o.value))).map((o) => ({ ...o, group: o.group ?? loadMoreGroup })))
        })
        .catch(() => {
          if (!cancelled) setFailed(true)
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, LOAD_DELAY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => [...local, ...more], [local, more])

  useEffect(() => {
    setHighlight(0)
  }, [q])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${highlight}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [highlight])

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((i) => Math.min(i + 1, Math.max(shown.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const option = shown[highlight]
      if (option) onPick(option)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'Tab') {
      onClose()
    }
  }

  return (
    <div className="absolute inset-x-0 top-full z-50 mt-1 min-w-[16rem] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xl">
      <div className="relative border-b border-[var(--border)]">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
          placeholder={searchPlaceholder ?? t('search')}
          aria-label={searchPlaceholder ?? t('search')}
          aria-controls={listId}
          aria-activedescendant={shown[highlight] ? `${listId}-${highlight}` : undefined}
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          className="h-10 w-full bg-transparent ps-9 pe-9 text-sm text-[var(--fg)] focus:outline-none"
        />
        {loading && <Loader2 className="absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--fg-muted)]" aria-hidden="true" />}
      </div>
      <ul ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1">
        {shown.map((option, i) => {
          const header = option.group && option.group !== shown[i - 1]?.group ? option.group : null
          const isSelected = selected(option.value)
          return (
            <li key={`${option.group ?? ''}:${option.value}`} role="presentation">
              {header && (
                <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--fg-muted)]" role="presentation">
                  {header}
                </div>
              )}
              <div
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick(option)}
                onMouseEnter={() => setHighlight(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-2 px-3 py-2 text-sm',
                  i === highlight ? 'bg-[var(--card-hover)]' : '',
                  isSelected ? 'font-medium text-[var(--accent-text)]' : 'text-[var(--fg)]',
                )}
              >
                {option.icon && <span className="shrink-0" aria-hidden="true">{option.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{option.label}</span>
                  {option.hint && <span className="block truncate text-xs font-normal text-[var(--fg-muted)]">{option.hint}</span>}
                </span>
                {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </div>
            </li>
          )
        })}
        {shown.length === 0 && !loading && (
          <li className="px-3 py-3 text-sm text-[var(--fg-muted)]" role="presentation">
            {failed ? t('searchFailed') : t('noResults')}
          </li>
        )}
        {loading && shown.length === 0 && (
          <li className="px-3 py-3 text-sm text-[var(--fg-muted)]" role="presentation">{t('searching')}</li>
        )}
      </ul>
    </div>
  )
}

/** Opens/closes the list; closes on a click outside. */
function usePopover() {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
    }
  }, [open])
  return { open, setOpen, rootRef }
}

const TRIGGER =
  'flex min-h-10 w-full items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-start text-sm text-[var(--fg)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-60'

export interface SearchSelectProps {
  id?: string
  value: string
  options: SearchOption[]
  onChange: (value: string, option: SearchOption) => void
  /** Label for a current value that is not in `options` (saved earlier, or found on the map). */
  valueLabel?: string
  placeholder?: string
  searchPlaceholder?: string
  loadMore?: (query: string) => Promise<SearchOption[]>
  loadMoreGroup?: string
  disabled?: boolean
  required?: boolean
  /** Classes for the closed field (defaults to the platform's field look). */
  className?: string
  'aria-label'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

export function SearchSelect({
  id,
  value,
  options,
  onChange,
  valueLabel,
  placeholder,
  searchPlaceholder,
  loadMore,
  loadMoreGroup,
  disabled,
  required,
  className,
  ...aria
}: SearchSelectProps) {
  const t = useTranslations('searchSelect')
  const listId = useId()
  const { open, setOpen, rootRef } = usePopover()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const current = options.find((o) => o.value === value)
  const label = current?.label ?? (value ? valueLabel ?? value : '')

  const close = useCallback(() => {
    setOpen(false)
    triggerRef.current?.focus()
  }, [setOpen])

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}
        className={cn(TRIGGER, className, 'flex items-center gap-2 text-start')}
        {...aria}
      >
        {current?.icon && <span className="shrink-0" aria-hidden="true">{current.icon}</span>}
        <span className={cn('min-w-0 flex-1 truncate', !label && 'text-[var(--fg-muted)]')}>{label || placeholder || t('choose')}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
      </button>
      {/* Lets the browser's own "required" check cover this field. */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => undefined}
          onFocus={() => triggerRef.current?.focus()}
          className="pointer-events-none absolute bottom-0 start-1/2 h-px w-px opacity-0"
        />
      )}
      {open && (
        <OptionList
          listId={listId}
          options={options}
          selected={(v) => v === value}
          onPick={(option) => {
            onChange(option.value, option)
            close()
          }}
          onClose={close}
          loadMore={loadMore}
          loadMoreGroup={loadMoreGroup}
          searchPlaceholder={searchPlaceholder}
        />
      )}
    </div>
  )
}

export interface MultiSearchSelectProps {
  id?: string
  value: string[]
  options: SearchOption[]
  onChange: (values: string[]) => void
  addLabel?: string
  searchPlaceholder?: string
  emptyLabel?: string
  disabled?: boolean
  'aria-label'?: string
}

/** Several values from one list, kept in the order they were added. */
export function MultiSearchSelect({
  id,
  value,
  options,
  onChange,
  addLabel,
  searchPlaceholder,
  emptyLabel,
  disabled,
  ...aria
}: MultiSearchSelectProps) {
  const t = useTranslations('searchSelect')
  const listId = useId()
  const { open, setOpen, rootRef } = usePopover()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const byValue = useMemo(() => new Map(options.map((o) => [o.value, o])), [options])
  const remaining = useMemo(() => options.filter((o) => !value.includes(o.value)), [options, value])

  return (
    <div ref={rootRef} className="relative space-y-2" role="group" {...aria}>
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((v) => {
            const option = byValue.get(v)
            return (
              <li key={v} className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card-hover)] py-1 pe-1 ps-2.5 text-xs text-[var(--fg)]">
                {option?.icon && <span aria-hidden="true">{option.icon}</span>}
                <span>{option?.label ?? v}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(value.filter((x) => x !== v))}
                  aria-label={t('remove', { label: option?.label ?? v })}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--border)] hover:text-[var(--fg)]"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        emptyLabel && <p className="text-xs text-[var(--fg-muted)]">{emptyLabel}</p>
      )}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled || remaining.length === 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-dashed border-[var(--border)] px-3 text-sm text-[var(--fg-secondary)] hover:bg-[var(--card-hover)] disabled:opacity-50"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        {addLabel ?? t('add')}
      </button>
      {open && (
        <OptionList
          listId={listId}
          options={remaining}
          selected={() => false}
          onPick={(option) => {
            onChange([...value, option.value])
          }}
          onClose={() => {
            setOpen(false)
            triggerRef.current?.focus()
          }}
          searchPlaceholder={searchPlaceholder}
        />
      )}
    </div>
  )
}
