'use client'

/**
 * Special requests on the booking page: a quiet "+ Special request" until the
 * guest wants it. Opened, it shows suggestions (kept by superusers) that add
 * or remove their text with a tap, and a box to write anything else.
 */
import { useId, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Check, MessageSquarePlus, X } from 'lucide-react'
import { presetText, useRequestPresets } from '@/services/reservation-requests.service'
import { cn } from '@/utils'

const SEPARATOR = /\s*[،,]\s*|\n+/

export function SpecialRequests({ value, onChange }: { value: string; onChange: (notes: string) => void }) {
  const t = useTranslations('reservation.requests')
  const locale = useLocale()
  const boxId = useId()
  const [open, setOpen] = useState(() => !!value)
  const { data: presets } = useRequestPresets()
  const joiner = locale.startsWith('en') ? ', ' : '، '
  const parts = value.split(SEPARATOR).map((p) => p.trim()).filter(Boolean)

  const toggle = (text: string) => {
    const next = parts.includes(text) ? parts.filter((p) => p !== text) : [...parts, text]
    onChange(next.join(joiner))
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={false}
        aria-controls={boxId}
        className="flex min-h-[44px] w-full items-center gap-2 rounded-xl border border-dashed border-[var(--border)] px-3 text-sm font-medium text-[var(--accent-text)] hover:border-[var(--accent-border)] hover:bg-[var(--accent-subtle)]"
        data-testid="special-requests-open"
      >
        <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
        {t('add')}
      </button>
    )
  }

  return (
    <div id={boxId} className="space-y-2 rounded-xl border border-[var(--border)] p-3" data-testid="special-requests">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`${boxId}-text`} className="text-sm font-medium text-[var(--fg)]">{t('title')}</label>
        <button
          type="button"
          onClick={() => { onChange(''); setOpen(false) }}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--card-hover)]"
          aria-label={t('remove')}
          title={t('remove')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {!!presets?.length && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('suggestions')}>
          {presets.map((preset) => {
            const text = presetText(preset, locale)
            if (!text) return null
            const on = parts.includes(text)
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(text)}
                className={cn(
                  'inline-flex min-h-[32px] items-center gap-1 rounded-full border px-3 text-xs transition-colors',
                  on
                    ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                    : 'border-[var(--border)] text-[var(--fg-muted)] hover:border-[var(--accent-border)] hover:text-[var(--fg)]',
                )}
              >
                {on && <Check className="h-3 w-3" aria-hidden="true" />}
                {text}
              </button>
            )
          })}
        </div>
      )}
      <textarea
        id={`${boxId}-text`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        maxLength={500}
        placeholder={t('placeholder')}
        className="w-full resize-y rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
      />
    </div>
  )
}
