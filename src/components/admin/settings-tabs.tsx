'use client'

/** Tabs and the save bar shared by long settings pages. */
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Card } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { cn } from '@/utils'

export interface SettingsTab<T extends string> {
  key: T
  label: string
  hasError?: boolean
}

export function SettingsTabs<T extends string>({ tabs, value, onChange, children }: {
  tabs: SettingsTab<T>[]
  value: T
  onChange: (tab: T) => void
  children: ReactNode
}) {
  const t = useTranslations('console.businessEdit')
  const baseId = useId()
  const refs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({})

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const step = e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0
    const at = tabs.findIndex((tab) => tab.key === value)
    const next =
      e.key === 'Home' ? tabs[0] : e.key === 'End' ? tabs[tabs.length - 1] : step ? tabs[(at + step + tabs.length) % tabs.length] : null
    if (!next) return
    e.preventDefault()
    onChange(next.key)
    refs.current[next.key]?.focus()
  }

  return (
    <>
      <div
        role="tablist"
        aria-label={t('sectionsAria')}
        onKeyDown={onKeyDown}
        className="scrollbar-hide mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]"
      >
        {tabs.map(({ key, label, hasError }) => (
          <button
            key={key}
            ref={(el) => {
              refs.current[key] = el
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${key}`}
            aria-selected={value === key}
            aria-controls={`${baseId}-panel`}
            tabIndex={value === key ? 0 : -1}
            onClick={(e) => {
              onChange(key)
              e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
            }}
            className={cn(
              '-mb-px inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors sm:px-4',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]',
              value === key ? 'border-[var(--accent)] text-[var(--fg)]' : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]',
            )}
          >
            {label}
            {hasError && (
              <span className="h-2 w-2 rounded-full bg-[var(--danger)]">
                <span className="sr-only">{t('tabHasError')}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${value}`} className="space-y-4">
        {children}
      </div>
    </>
  )
}

/** Render it only while there are unsaved changes: it also guards leaving the page. */
export function UnsavedBar({ saving, onDiscard, onSave }: {
  saving: boolean
  onDiscard: () => void
  onSave: () => void
}) {
  const t = useTranslations('console')

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  return (
    <div className="sticky bottom-0 z-20 pb-4 pt-6">
      <Card padding="none" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-lg">
        <p role="status" className="text-sm font-medium text-[var(--fg)]">
          {saving ? t('savingEllipsis') : t('businessEdit.unsaved')}
        </p>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" disabled={saving} onClick={onDiscard}>
            {t('businessEdit.discard')}
          </Button>
          <Button type="button" loading={saving} onClick={onSave}>
            {t('saveChanges')}
          </Button>
        </div>
      </Card>
    </div>
  )
}
