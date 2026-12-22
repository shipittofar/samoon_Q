'use client'

/**
 * The categories of one or more business types, to search and pick many of.
 * The section title and the choices follow `types`; when the types change,
 * picks that no longer fit are dropped.
 */
import { useEffect, useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Search } from 'lucide-react'
import { ErrorBox } from '@/components/superadmin/shared'
import { Skeleton } from '@/components/ui'
import { useBusinessTypes } from '@/hooks/useBusinessTypes'
import { normalizeSearchText } from '@/lib/search-normalize'
import { categoriesFor } from '@/services/business-types.service'
import { cn } from '@/utils'

/** Fewer choices than this fit on screen without a search box. */
const SEARCH_FROM = 8

export function CategoryPicker({ types, value, onChange, hint, error }: {
  types: readonly string[]
  value: number[]
  onChange: (ids: number[]) => void
  hint?: string
  error?: string
}) {
  const t = useTranslations('categoryPicker')
  const { types: catalog, isError, retry } = useBusinessTypes()
  const [query, setQuery] = useState('')
  const id = useId()

  const shown = (catalog ?? [])
    .filter((type) => types.includes(type.slug))
    .map((type) => ({ ...type, categories: type.categories.filter((c) => c.active || value.includes(c.id)) }))

  const fitting = catalog ? categoriesFor(catalog, types, value) : value
  const stale = fitting.length !== value.length
  useEffect(() => {
    if (stale) onChange(fitting)
  })
  const typesKey = types.join(',')
  useEffect(() => setQuery(''), [typesKey])

  if (!types.length) return null
  if (isError) return <ErrorBox message={t('loadFailed')} onRetry={retry} />
  if (!catalog) {
    return (
      <div role="status" aria-label={t('loading')} className="space-y-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    )
  }

  const total = shown.reduce((n, type) => n + type.categories.length, 0)
  const q = normalizeSearchText(query)
  const matching = shown
    .map((type) => ({ ...type, categories: q ? type.categories.filter((c) => normalizeSearchText(c.name).includes(q)) : type.categories }))
    .filter((type) => type.categories.length > 0)
  const title = [...new Set(shown.map((type) => type.categoryLabel).filter(Boolean))].join(' · ') || t('title')
  const toggle = (category: number) =>
    onChange(value.includes(category) ? value.filter((v) => v !== category) : [...value, category])

  return (
    <div role="group" aria-labelledby={`${id}-title`} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} className="min-w-0" data-testid="category-picker">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p id={`${id}-title`} className="text-sm font-medium text-[var(--fg)]">{title}</p>
        {value.length > 0 && (
          <p className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
            <span role="status">{t('selected', { count: value.length })}</span>
            <button type="button" onClick={() => onChange([])} className="min-h-6 font-medium text-[var(--accent-text)] hover:underline">
              {t('clear')}
            </button>
          </p>
        )}
      </div>
      <p id={`${id}-hint`} className="mb-3 text-xs text-[var(--fg-muted)]">{hint ?? t('hint')}</p>

      {total === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-center text-sm text-[var(--fg-muted)]">{t('empty')}</p>
      ) : (
        <div className={cn('overflow-hidden rounded-xl border bg-[var(--card)]', error ? 'border-[var(--danger)]' : 'border-[var(--border)]')}>
          {total >= SEARCH_FROM && (
            <div className="relative border-b border-[var(--border)]">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                // Enter must not send the form around it.
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault()
                }}
                placeholder={t('search')}
                aria-label={t('searchIn', { title })}
                className="h-11 w-full bg-transparent pe-3 ps-9 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
              />
            </div>
          )}
          <div className="max-h-72 space-y-4 overflow-y-auto p-3">
            {matching.length === 0 && <p role="status" className="py-4 text-center text-sm text-[var(--fg-muted)]">{t('noMatch', { query })}</p>}
            {matching.map((type) => (
              <div key={type.slug}>
                {shown.length > 1 && <p className="mb-2 text-xs font-semibold text-[var(--fg-muted)]">{type.categoryLabel} · {type.name}</p>}
                <div className="flex flex-wrap gap-2">
                  {type.categories.map((category) => {
                    const on = value.includes(category.id)
                    return (
                      <button
                        key={category.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(category.id)}
                        title={category.active ? undefined : t('off')}
                        className={cn(
                          'inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-start text-sm transition-colors',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                          on
                            ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] font-medium text-[var(--accent-text)]'
                            : 'border-[var(--border)] text-[var(--fg-secondary)] hover:bg-[var(--card-hover)]',
                          !category.active && 'border-dashed',
                        )}
                      >
                        {on && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        {category.name}
                        {!category.active && <span className="sr-only">({t('off')})</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-[var(--danger-text)]">{error}</p>}
    </div>
  )
}
