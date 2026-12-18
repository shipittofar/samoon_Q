'use client'

/** One branch's week: open or closed per day, with its hours. */
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/Button'
import { hoursNote, starterHours, weekFor, wrongDays } from '@/lib/branch-hours-form'
import type { BranchBusinessHours } from '@/types/branch'

const timeClass =
  'h-10 rounded-xl border border-[var(--border-input)] bg-[var(--input-bg)] px-2.5 text-sm text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] aria-[invalid=true]:border-[var(--danger)]'

export function WeekHoursFields({ hours, onChange }: {
  /** [] when the branch has no hours yet. */
  hours: BranchBusinessHours[]
  onChange: (hours: BranchBusinessHours[]) => void
}) {
  const t = useTranslations('console.businessEdit.hours')
  const tc = useTranslations('console')
  const tDay = useTranslations('presets.days')
  const week = weekFor(useLocale())
  const wrong = wrongDays(hours)
  const first = hours.find((h) => h.day === week[0])

  if (hours.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--fg-muted)]">{t('notSetHint')}</p>
        <Button type="button" variant="secondary" size="sm" onClick={() => onChange(starterHours())}>{t('start')}</Button>
      </div>
    )
  }

  const setDay = (day: BranchBusinessHours['day'], change: Partial<BranchBusinessHours>) =>
    onChange(hours.map((h) => (h.day === day ? { ...h, ...change } : h)))

  return (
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
      {first && (
        <Button type="button" variant="ghost" size="sm" className="mt-3" onClick={() => onChange(hours.map((h) => ({ ...first, day: h.day })))}>
          {t('sameAsFirst', { day: tDay(week[0]) })}
        </Button>
      )}
    </>
  )
}
