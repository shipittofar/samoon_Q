'use client'

/** Opening hours of every branch of a business, on one screen. */
import { useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { ChevronDown, Copy } from 'lucide-react'
import { Badge, Card, Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import type { BranchHoursDraft, BranchHoursRow } from '@/hooks/use-branch-hours-draft'
import { hoursNote, starterHours, weekFor, wrongDays } from '@/lib/branch-hours-form'
import type { BranchBusinessHours } from '@/types/branch'
import { cn } from '@/utils'

const timeClass =
  'h-10 rounded-xl border border-[var(--border-input)] bg-[var(--input-bg)] px-2.5 text-sm text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] aria-[invalid=true]:border-[var(--danger)]'

export function BranchHoursEditor({ draft }: { draft: BranchHoursDraft }) {
  const t = useTranslations('console.businessEdit.hours')

  if (draft.isLoading) return <Skeleton className="h-72 w-full rounded-2xl" />
  if (draft.isError) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--danger-text)]">{t('loadFailed')}</p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void draft.refetch()}>{t('retry')}</Button>
      </Card>
    )
  }
  if (draft.rows.length === 0) {
    return (
      <Card className="space-y-2 text-sm">
        <p className="text-[var(--fg-muted)]">{t('noBranches')}</p>
        <Link href="/console/branches/new" className="font-medium text-[var(--accent-text)] hover:underline">{t('addBranch')}</Link>
      </Card>
    )
  }

  return (
    <>
      <p className="max-w-prose text-sm leading-relaxed text-[var(--fg-muted)]">{t('hint')}</p>
      {draft.rows.map((row) => (
        <BranchHoursCard
          key={row.branch.id}
          row={row}
          startOpen={draft.rows.length <= 2}
          onChange={(hours) => draft.setHours(row.branch.id, hours)}
          onCopyToAll={draft.rows.length > 1 ? () => draft.copyToAll(row.hours) : undefined}
        />
      ))}
    </>
  )
}

function BranchHoursCard({ row, startOpen, onChange, onCopyToAll }: {
  row: BranchHoursRow
  startOpen: boolean
  onChange: (hours: BranchBusinessHours[]) => void
  onCopyToAll?: () => void
}) {
  const t = useTranslations('console.businessEdit.hours')
  const tc = useTranslations('console')
  const tDay = useTranslations('presets.days')
  const week = weekFor(useLocale())
  const { branch, hours, changed } = row
  const wrong = wrongDays(hours)
  const [openByUser, setOpenByUser] = useState<boolean | null>(null)
  // A changed week with a wrong day never hides its error.
  const open = (openByUser ?? startOpen) || (changed && wrong.length > 0)
  const panelId = `branch-hours-${branch.id}`

  const setDay = (day: BranchBusinessHours['day'], change: Partial<BranchBusinessHours>) =>
    onChange(hours.map((h) => (h.day === day ? { ...h, ...change } : h)))

  const first = hours.find((h) => h.day === week[0])

  return (
    <Card padding="none" role="group" aria-label={branch.name}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpenByUser(!open)}
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] sm:px-6"
      >
        <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-base font-semibold text-[var(--fg)]">{branch.name}</span>
          {branch.location?.city && <span className="text-sm text-[var(--fg-muted)]">{branch.location.city}</span>}
          {hours.length === 0 && <Badge variant="secondary">{t('notSet')}</Badge>}
          {changed && <Badge variant="info">{t('changed')}</Badge>}
        </span>
        <ChevronDown className={cn('h-5 w-5 shrink-0 text-[var(--fg-muted)] transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>

      {open && (
        <div id={panelId} className="border-t border-[var(--border)] px-4 py-4 sm:px-6">
          {hours.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[var(--fg-muted)]">{t('notSetHint')}</p>
              <Button type="button" variant="secondary" size="sm" onClick={() => onChange(starterHours())}>{t('start')}</Button>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-[var(--border)]">
                {week.map((day) => {
                  const h = hours.find((entry) => entry.day === day)
                  if (!h) return null
                  const label = tDay(day)
                  const bad = wrong.includes(day)
                  return (
                    <li key={day} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 first:pt-0">
                      <label className="flex min-h-10 w-36 cursor-pointer items-center gap-2.5 text-sm font-medium text-[var(--fg)]">
                        <input
                          type="checkbox"
                          checked={!h.isClosed}
                          aria-label={t('openOn', { day: label })}
                          onChange={(e) => setDay(day, { isClosed: !e.target.checked })}
                          className="h-4 w-4 rounded accent-[var(--accent)]"
                        />
                        {label}
                      </label>
                      {h.isClosed ? (
                        <span className="text-sm text-[var(--fg-muted)]">{tc('closedLabel')}</span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <input
                            type="time"
                            value={h.open}
                            aria-invalid={bad}
                            aria-label={tc('openTimeAria', { day: label })}
                            onChange={(e) => setDay(day, { open: e.target.value })}
                            className={timeClass}
                          />
                          <span className="text-sm text-[var(--fg-muted)]">{t('to')}</span>
                          <input
                            type="time"
                            value={h.close}
                            aria-invalid={bad}
                            aria-label={tc('closeTimeAria', { day: label })}
                            onChange={(e) => setDay(day, { close: e.target.value })}
                            className={timeClass}
                          />
                        </span>
                      )}
                      {bad && <p role="alert" className="w-full text-xs text-[var(--danger-text)]">{t('wrongDay')}</p>}
                      {!bad && hoursNote(h) && (
                        <p className="w-full text-xs text-[var(--fg-muted)]">{t(`note.${hoursNote(h)}`, { close: h.close })}</p>
                      )}
                    </li>
                  )
                })}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                {first && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onChange(hours.map((h) => ({ ...first, day: h.day })))}
                  >
                    {t('sameAsFirst', { day: tDay(week[0]) })}
                  </Button>
                )}
                {onCopyToAll && (
                  <Button type="button" variant="secondary" size="sm" onClick={onCopyToAll}>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('copyToAll')}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  )
}
