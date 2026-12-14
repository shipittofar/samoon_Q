'use client'

/**
 * The kitchen's own settings, beside sound and refresh on the kitchen
 * screen: dish timing (the whole order ready together), batch alerts (the
 * same dish of several orders made in one go), the batch window and the
 * time used for dishes without one on the menu. Saved on the branch, so
 * every kitchen screen of it works the same; kitchen.manage may change them.
 */
import { useId } from 'react'
import { useTranslations } from 'next-intl'
import { usePermission } from '@/hooks'
import { useKitchenQueue, useUpdateKitchenSettings } from '@/hooks/kitchen'
import type { KitchenSettings } from '@/services/kitchen.service'

const WINDOW_OPTIONS = [1, 2, 3, 4, 5]

interface ToggleProps {
  label: string
  hint: string
  checked: boolean
  disabled: boolean
  onChange: (on: boolean) => void
}

function Toggle({ label, hint, checked, disabled, onChange }: ToggleProps) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-[var(--fg)]">{label}</label>
        <p className="text-xs text-[var(--fg-muted)]">{hint}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${checked ? 'bg-[var(--accent)]' : 'bg-[var(--border)]'}`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'start-[1.375rem]' : 'start-0.5'}`}
        />
      </button>
    </div>
  )
}

interface KitchenSettingsPanelProps {
  tenantId: string
  branchId: string
}

export function KitchenSettingsPanel({ tenantId, branchId }: KitchenSettingsPanelProps) {
  const t = useTranslations('kitchen')
  const { data } = useKitchenQueue(tenantId, branchId, 0)
  const update = useUpdateKitchenSettings(tenantId, branchId)
  const canEdit = usePermission('kitchen.manage')
  const windowId = useId()
  const prepId = useId()
  const settings = data?.settings
  if (!settings) {
    return <div className="text-sm text-[var(--fg-muted)]">{t('settingsUnavailable')}</div>
  }
  const save = (patch: Partial<KitchenSettings>) => update.mutate(patch)
  const disabled = !canEdit

  return (
    <div className="space-y-4" data-testid="kitchen-settings">
      <h2 className="text-sm font-bold text-[var(--fg)]">{t('settingsTitle')}</h2>
      {!canEdit && <p className="text-xs text-[var(--fg-muted)]">{t('settingsReadOnly')}</p>}
      <Toggle
        label={t('settingTiming')}
        hint={t('settingTimingHint')}
        checked={settings.timing_enabled}
        disabled={disabled}
        onChange={(on) => save({ timing_enabled: on })}
      />
      <Toggle
        label={t('settingBatches')}
        hint={t('settingBatchesHint')}
        checked={settings.batch_alerts_enabled}
        disabled={disabled}
        onChange={(on) => save({ batch_alerts_enabled: on })}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={windowId} className="text-sm text-[var(--fg)]">{t('settingWindow')}</label>
        <select
          id={windowId}
          value={settings.batch_window_minutes}
          disabled={disabled || !settings.batch_alerts_enabled}
          onChange={(e) => save({ batch_window_minutes: Number(e.target.value) })}
          className="min-h-[36px] rounded-md border border-[var(--border)] bg-[var(--card)] px-2 text-sm disabled:opacity-50"
        >
          {WINDOW_OPTIONS.map((m) => (
            <option key={m} value={m}>{t('minutes', { minutes: m })}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label htmlFor={prepId} className="text-sm text-[var(--fg)]">{t('settingDefaultPrep')}</label>
          <p className="text-xs text-[var(--fg-muted)]">{t('settingDefaultPrepHint')}</p>
        </div>
        <input
          id={prepId}
          type="number"
          inputMode="numeric"
          min={1}
          max={180}
          defaultValue={settings.default_prep_minutes}
          key={settings.default_prep_minutes}
          disabled={disabled || !settings.timing_enabled}
          onBlur={(e) => {
            const value = Math.round(Number(e.target.value))
            if (value >= 1 && value <= 180 && value !== settings.default_prep_minutes) save({ default_prep_minutes: value })
            else e.target.value = String(settings.default_prep_minutes)
          }}
          className="min-h-[36px] w-20 rounded-md border border-[var(--border)] bg-[var(--card)] px-2 text-sm disabled:opacity-50"
        />
      </div>
      {update.isError && (
        <p role="alert" className="text-xs text-[var(--danger-text)]">{t('settingsFailed')}</p>
      )}
    </div>
  )
}
