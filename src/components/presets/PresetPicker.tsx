'use client'

/**
 * "Use a ready-made …" — lists the platform presets of a kind for the current
 * business type and hands the chosen one's data to the form. Nothing is saved
 * here: the owner reviews the filled form and saves it as usual.
 * Renders nothing when there are no presets.
 */
import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useQuery } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { selectClass } from '@/components/superadmin/shared'
import { useTenantStore } from '@/stores'
import { presetService, type OwnerPreset, type PresetKind } from '@/services/presets.service'

export function PresetPicker<K extends PresetKind>({
  kind,
  onApply,
  disabled,
  className,
}: {
  kind: K
  onApply: (preset: OwnerPreset<K>) => void
  disabled?: boolean
  className?: string
}) {
  const t = useTranslations('presets')
  const locale = useLocale()
  const businessTypes = useTenantStore((s) => s.tenant?.businessTypes) ?? []
  const [picked, setPicked] = useState('')
  const [applied, setApplied] = useState<string | null>(null)

  const { data: presets = [] } = useQuery({
    queryKey: ['platform-presets', kind, locale, businessTypes.join(',')],
    queryFn: () => presetService.list(kind, { businessTypes, language: locale }),
    staleTime: 5 * 60_000,
  })

  if (presets.length === 0) return null
  const chosen = presets.find((p) => p.id === picked)

  return (
    <div className={`flex flex-col gap-2 rounded-xl border border-dashed border-[var(--border)] p-3 ${className ?? ''}`} data-testid={`preset-picker-${kind}`}>
      <label htmlFor={`preset-${kind}`} className="flex items-center gap-1.5 text-sm font-medium text-[var(--fg)]">
        <Sparkles className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        {t(`use.${kind}`)}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          id={`preset-${kind}`}
          className={`${selectClass} flex-1`}
          value={picked}
          disabled={disabled}
          onChange={(e) => {
            setPicked(e.target.value)
            setApplied(null)
          }}
        >
          <option value="">{t('choose')}</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled || !chosen}
          onClick={() => {
            if (!chosen) return
            onApply(chosen)
            setApplied(chosen.name)
          }}
        >
          {t('apply')}
        </Button>
      </div>
      {chosen?.description && <p className="text-xs text-[var(--fg-muted)]">{chosen.description}</p>}
      {applied && (
        <p role="status" className="text-xs text-[var(--success-text)]">
          {t('applied', { name: applied })}
        </p>
      )}
    </div>
  )
}
