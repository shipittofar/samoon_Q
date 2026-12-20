'use client'

/**
 * WhereWhatBar — Discover's compact search bar: one 48px row with the place
 * as a tappable token ("📍 Ramsar ⌄") and the search text beside it. Neither
 * part is typed into here: "where" opens the city panel, "what" opens the
 * search overlay with suggestions.
 */
import { ChevronDown, MapPin, Search, X } from 'lucide-react'
import { cn } from '@/utils'

export function WhereWhatBar({
  where,
  whereMuted = false,
  onWhere,
  query,
  placeholder,
  onWhat,
  onClear,
  searchLabel,
  whereLabel,
  clearLabel,
  className,
}: {
  /** The place shown in the token, e.g. "Ramsar" or "Map area". */
  where: string
  /** No place chosen yet: show the token as a prompt. */
  whereMuted?: boolean
  onWhere: () => void
  query: string
  placeholder: string
  onWhat: () => void
  onClear: () => void
  searchLabel: string
  whereLabel: string
  clearLabel: string
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex h-12 w-full items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-[0_1px_2px_rgba(0,0,0,.04),0_4px_14px_rgba(0,0,0,.05)]',
        className,
      )}
      role="search"
    >
      <button
        type="button"
        onClick={onWhere}
        aria-label={`${whereLabel}: ${where}`}
        className={cn(
          'inline-flex h-full max-w-[45%] shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-semibold transition-colors',
          whereMuted
            ? 'bg-[var(--card-hover)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
            : 'bg-[var(--accent-subtle)] text-[var(--accent-text)] hover:brightness-95',
        )}
        data-testid="where-button"
      >
        <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{where}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onWhat}
        aria-label={searchLabel}
        className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-xl px-2.5 text-start text-sm hover:bg-[var(--card-hover)]"
        data-testid="what-button"
      >
        <Search className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
        <span className={cn('truncate', query ? 'font-medium text-[var(--fg)]' : 'text-[var(--fg-muted)]')}>{query || placeholder}</span>
      </button>
      {query && (
        <button
          type="button"
          onClick={onClear}
          aria-label={clearLabel}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--fg)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
