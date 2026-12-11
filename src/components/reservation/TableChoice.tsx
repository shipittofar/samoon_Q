'use client'

/**
 * Choosing a table once a time is chosen, at a branch booked by floor plan
 * table. "Any free table" is the default: the server seats the party at the
 * table that suits it best. Nothing shows at a branch without a floor plan.
 */
import { useTranslations } from 'next-intl'
import { Armchair, Sparkles } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import type { FreeTable } from '@/services/reservation-tables.service'
import type { ReservationTable } from '@/types'
import { cn } from '@/utils'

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
}: {
  tables: FreeTable[] | undefined
  loading: boolean
  /** The chosen table's id; null: any free table. */
  value: string | null
  onChange: (tableId: string | null) => void
}) {
  const t = useTranslations('reservation.table')
  if (loading) {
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

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-[var(--fg)]">{t('heading')}</p>
      <div role="radiogroup" aria-label={t('groupAria')} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {option(
          null,
          <>
            <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--fg)]">
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              {t('any')}
            </span>
            <span className="mt-0.5 block text-xs text-[var(--fg-muted)]">{t('anyHint')}</span>
          </>,
          'table-choice-any',
        )}
        {tables.map((table) =>
          option(
            table.id,
            <>
              <span className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-[var(--fg)]" dir="ltr">
                  <Armchair className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  {table.code}
                </span>
                <span className="text-xs text-[var(--fg-muted)]">{t('seats', { count: table.seats })}</span>
              </span>
              {where(table) && <span className="mt-0.5 block truncate text-xs text-[var(--fg-muted)]">{where(table)}</span>}
              {table.tags.some((tag) => (TAGS as readonly string[]).includes(tag)) && (
                <span className="mt-1 flex flex-wrap gap-1">
                  {table.tags.filter((tag) => (TAGS as readonly string[]).includes(tag)).map((tag) => (
                    <span key={tag} className="rounded-full bg-[var(--card-hover)] px-2 py-0.5 text-[11px] text-[var(--fg-muted)]">
                      {t(`tags.${tag}`)}
                    </span>
                  ))}
                </span>
              )}
            </>,
            `table-choice-${table.code}`,
          ),
        )}
      </div>
    </div>
  )
}
