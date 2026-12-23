'use client'

/**
 * Choosing the branch on the booking page. On a wide screen it is a list in
 * its own column; a search box shows once there are many branches, and long
 * lists draw more rows as they scroll into view. On a phone the chosen branch
 * is one row that opens the same list.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, ChevronDown, MapPin, Search } from 'lucide-react'
import type { Branch } from '@/types/branch'
import { cn } from '@/utils'

const PAGE = 20
const SEARCH_FROM = 7

export function BranchPicker({ branches, value, onChange }: {
  branches: Branch[]
  value: string
  onChange: (branchId: string) => void
}) {
  const t = useTranslations('reservation.branchPicker')
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const sentinel = useRef<HTMLLIElement>(null)
  const chosen = branches.find((b) => b.id === value)

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return branches
    return branches.filter((b) =>
      [b.name, b.location?.city, b.location?.address, b.location?.displayAddress].some((s) => s?.toLowerCase().includes(q)))
  }, [branches, query])
  const visible = matches.slice(0, shown)

  // Draw the next rows when the end of the list scrolls into view.
  useEffect(() => {
    const el = sentinel.current
    if (!el || shown >= matches.length) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setShown((n) => n + PAGE)
    }, { rootMargin: '120px' })
    io.observe(el)
    return () => io.disconnect()
  }, [shown, matches.length])

  const pick = (id: string) => {
    onChange(id)
    setPhoneOpen(false)
  }
  const where = (b: Branch) =>
    b.location?.displayAddress || [b.location?.city, b.location?.address].filter(Boolean).join(' · ')
  const listOpenOnPhone = phoneOpen || !chosen

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 sm:p-4" aria-labelledby="branch-picker-title">
      <h2 id="branch-picker-title" className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--fg)]">
        <MapPin className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        {t('title')}
        {branches.length > 1 && <span className="font-normal text-[var(--fg-muted)]">· {t('count', { count: branches.length })}</span>}
      </h2>

      {/* Phone: the chosen branch, one tap opens the list. */}
      {chosen && branches.length > 1 && (
        <button
          type="button"
          onClick={() => setPhoneOpen((o) => !o)}
          aria-expanded={phoneOpen}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-3 text-start lg:hidden"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-[var(--accent-text)]">{chosen.name}</span>
            {where(chosen) && <span className="block truncate text-xs text-[var(--fg-muted)]"><bdi>{where(chosen)}</bdi></span>}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--accent-text)]">
            {t('change')}
            <ChevronDown className={cn('h-4 w-4 transition-transform', phoneOpen && 'rotate-180')} aria-hidden="true" />
          </span>
        </button>
      )}

      <div className={cn(listOpenOnPhone || branches.length === 1 ? 'block' : 'hidden', 'mt-2 lg:mt-0 lg:block')}>
        {branches.length >= SEARCH_FROM && (
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-subtle)]" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setShown(PAGE) }}
              placeholder={t('search')}
              aria-label={t('search')}
              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] ps-9 pe-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        )}
        <ul role="radiogroup" aria-labelledby="branch-picker-title" className="max-h-[min(22rem,50vh)] space-y-1 overflow-y-auto overscroll-contain pe-1">
          {visible.map((b) => {
            const on = b.id === value
            return (
              <li key={b.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => pick(b.id)}
                  className={cn(
                    'flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-start transition-colors',
                    on ? 'bg-[var(--accent-subtle)]' : 'hover:bg-[var(--card-hover)]',
                  )}
                >
                  <span className="min-w-0">
                    <span className={cn('block truncate text-sm font-medium', on ? 'text-[var(--accent-text)]' : 'text-[var(--fg)]')}>{b.name}</span>
                    {where(b) && <span className="block truncate text-xs text-[var(--fg-muted)]"><bdi>{where(b)}</bdi></span>}
                  </span>
                  {on && <Check className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />}
                </button>
              </li>
            )
          })}
          {shown < matches.length && <li ref={sentinel} className="h-6" aria-hidden="true" />}
          {!matches.length && <li className="px-3 py-4 text-center text-sm text-[var(--fg-muted)]">{t('noMatch')}</li>}
        </ul>
      </div>
    </section>
  )
}
