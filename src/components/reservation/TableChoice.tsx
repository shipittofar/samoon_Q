'use client'

/**
 * Choosing a table once a time is chosen, at a branch booked by floor plan
 * table. Nothing is chosen for the guest: they pick a table, or "any free
 * table", where the server seats the party at the table that suits it best. Nothing shows at a branch without a floor plan.
 * With the branch's plan at hand the free tables are picked on the map; a
 * list shows the same choices.
 */
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Armchair, List, Map as MapIcon, Sparkles } from 'lucide-react'
import { Skeleton, Ltr } from '@/components/ui'
import { usePublicFloorPlan } from '@/hooks/floor-plans'
import type { FreeTable } from '@/services/reservation-tables.service'
import type { ReservationTable } from '@/types'
import { cn } from '@/utils'
import { TableMap } from './TableMap'

const TAGS = ['window', 'outdoor', 'quiet', 'accessible', 'sofa', 'private', 'view', 'smoking'] as const

/** "Table A-01" with its name, for showing a reservation's tables. */
export function tableLabel(t: (key: string, values?: Record<string, string | number>) => string, tables: ReservationTable[]): string {
  return tables.map((table) => t('label', { code: table.code })).join(' + ')
}

function where(table: { area_name: string; floor_name: string; name: string }): string {
  return [table.name, table.area_name, table.floor_name].filter(Boolean).join(' · ')
}

export function TableChoice({
  tables,
  loading,
  value,
  onChange,
  branchId,
}: {
  tables: FreeTable[] | undefined
  loading: boolean
  /** The chosen table's id; null: any free table; undefined: nothing chosen yet. */
  value: string | null | undefined
  onChange: (tableId: string | null) => void
  /** Whose floor plan to show the free tables on. */
  branchId?: string
}) {
  const t = useTranslations('reservation.table')
  // Asked for as soon as the branch is known (the booking page fetches it early too), so the map is
  // ready when the free tables arrive instead of a list showing first and turning into the map.
  const plan = usePublicFloorPlan(branchId)
  const planHasTables = !!plan.data?.floors?.some((f) => f.tables.length > 0)
  const [view, setView] = useState<'map' | 'list'>('map')
  const knownTables = new Set((plan.data?.floors ?? []).flatMap((f) => f.tables.map((tb) => tb.id)))
  // The map only when the plan has every free table on it (it may be older or newer than the list).
  const mapReady = !!tables?.length && tables.every((tb) => knownTables.has(tb.id))
  const tagsOf = (table: FreeTable) => table.tags.filter((tag) => (TAGS as readonly string[]).includes(tag))
  const describe = (table: FreeTable) =>
    [t('label', { code: table.code }), t('seats', { count: table.seats }), where(table), ...tagsOf(table).map((tag) => t(`tags.${tag}`))]
      .filter(Boolean).join(', ')
  // While the free tables or the plan load, hold the map's place (or the list's, at a branch with no plan).
  if (loading || (plan.isLoading && !!tables?.length)) {
    if (plan.isLoading || planHasTables) {
      return (
        <div className="space-y-3" aria-busy="true" data-testid="table-choice-loading">
          <Skeleton className="h-5 w-32 rounded-md" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="aspect-[16/9] max-h-[60vh] w-full rounded-xl" />
        </div>
      )
    }
    return (
      <div className="flex flex-wrap gap-2" aria-busy="true">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-40 rounded-xl" />)}
      </div>
    )
  }
  if (!tables?.length) return null

  const option = (id: string | null, body: React.ReactNode, testId: string) => (
    <button
      key={id ?? 'any'}
      type="button"
      role="radio"
      aria-checked={value === id}
      data-testid={testId}
      onClick={() => onChange(id)}
      className={cn(
        'min-h-[64px] rounded-xl border-2 px-3 py-2 text-start transition-all',
        value === id
          ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)]'
          : 'border-[var(--border)] hover:border-[var(--accent-border)]/50',
      )}
    >
      {body}
    </button>
  )

  const anyBody = (
    <>
      <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--fg)]">
        <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
        {t('any')}
      </span>
      <span className="mt-0.5 block text-xs text-[var(--fg-muted)]">{t('anyHint')}</span>
    </>
  )
  const tableBody = (table: FreeTable) => (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--fg)]">
          <Armchair className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
          <Ltr>{table.code}</Ltr>
        </span>
        <span className="text-xs text-[var(--fg-muted)]">{t('seats', { count: table.seats })}</span>
      </span>
      {where(table) && <span className="mt-0.5 block truncate text-xs text-[var(--fg-muted)]">{where(table)}</span>}
      {tagsOf(table).length > 0 && (
        <span className="mt-1 flex flex-wrap gap-1">
          {tagsOf(table).map((tag) => (
            <span key={tag} className="rounded-full bg-[var(--card-hover)] px-2 py-0.5 text-[11px] text-[var(--fg-muted)]">
              {t(`tags.${tag}`)}
            </span>
          ))}
        </span>
      )}
    </>
  )
  const chosen = tables.find((tb) => tb.id === value)

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-medium text-[var(--fg)]">{t('heading')}</p>
      {mapReady && (
        <div role="group" aria-label={t('viewAria')} className="flex rounded-lg border border-[var(--border)] p-0.5">
          {(['map', 'list'] as const).map((v) => (
            <button
              key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={cn(
                'flex min-h-[32px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium',
                view === v ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]',
              )}
            >
              {v === 'map' ? <MapIcon className="h-3.5 w-3.5" aria-hidden="true" /> : <List className="h-3.5 w-3.5" aria-hidden="true" />}
              {t(v === 'map' ? 'viewMap' : 'viewList')}
            </button>
          ))}
        </div>
      )}
    </div>
  )

  if (mapReady && view === 'map') {
    return (
      <div className="space-y-3">
        {header}
        <p className="text-xs text-[var(--fg-muted)]">{t('mapHint')}</p>
        <div role="radiogroup" aria-label={t('groupAria')}>{option(null, anyBody, 'table-choice-any')}</div>
        <TableMap floors={plan.data!.floors} free={tables} value={value ?? null} onChange={onChange} describe={describe} />
        <div aria-live="polite" className="rounded-xl border border-[var(--border)] px-3 py-2" data-testid="table-choice-chosen">
          {chosen ? tableBody(chosen) : <span className="text-sm text-[var(--fg-muted)]">{t(value === undefined ? 'choose' : 'noneChosen')}</span>}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {header}
      <div role="radiogroup" aria-label={t('groupAria')} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {option(null, anyBody, 'table-choice-any')}
        {tables.map((table) => option(table.id, tableBody(table), `table-choice-${table.code}`))}
      </div>
    </div>
  )
}
