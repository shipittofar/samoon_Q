'use client'

import { useTranslations } from 'next-intl'
import { ANALYTICS_MONTHS, type AnalyticsMonths } from '@/lib/analytics-period'

interface AnalyticsPeriodPickerProps {
  value: AnalyticsMonths
  onChange: (months: AnalyticsMonths) => void
}

/** Monthly / 3 / 6 / 9 / 12 months, for the analytics pages. */
export function AnalyticsPeriodPicker({ value, onChange }: AnalyticsPeriodPickerProps) {
  const t = useTranslations('console')
  return (
    <div role="group" aria-label={t('analyticsPeriodAria')} className="flex flex-wrap gap-1">
      {ANALYTICS_MONTHS.map((months) => (
        <button
          key={months}
          type="button"
          aria-pressed={value === months}
          onClick={() => onChange(months)}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            value === months
              ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
              : 'text-[var(--fg-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--fg)]'
          }`}
        >
          {t(`analyticsPeriods.m${months}`)}
        </button>
      ))}
    </div>
  )
}
