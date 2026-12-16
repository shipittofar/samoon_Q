'use client'

/**
 * ServiceAreaEditor — Phase L1. Lets an owner keep the vertical default or set
 * a custom service area (mode + radius) for a branch, previewed on a map. The
 * pin itself is placed on the map of the branch's location section.
 *
 * Circle only in L1; polygons and fee/ETA zones are modelled already
 * (BranchServiceArea) and get an editor in a later step.
 */
import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ChoiceRow } from '@/components/admin/tenant-settings-controls'
import { MapViewLazy } from '@/components/maps'
import { Input } from '@/components/ui/Input'
import { useTenantVertical } from '@/hooks/verticals'
import { readMapsSettings } from '@/lib/maps/config'
import { isValidGeoPoint, resolveBranchServiceArea } from '@/lib/geo'
import type { BranchCheckout, BranchServiceArea, ServiceAreaMode } from '@/types/branch'

const MODES: ServiceAreaMode[] = ['delivery', 'on_site', 'visit_only']
const MIN_KM = 0.1

export function ServiceAreaEditor({
  value,
  checkout,
  latitude,
  longitude,
  onChange,
}: {
  /** null/undefined → use the default (delivery radius or vertical default). */
  value: BranchServiceArea | null | undefined
  checkout: BranchCheckout
  latitude: number | null
  longitude: number | null
  onChange: (next: BranchServiceArea | null) => void
}) {
  const t = useTranslations('console')
  const tVerticals = useTranslations('verticals')
  const vertical = useTenantVertical()
  const settings = useMemo(() => readMapsSettings(), [])
  const maxKm = settings.maxServiceRadiusKm

  const center = useMemo(() => {
    const p = { lat: Number(latitude), lng: Number(longitude) }
    return isValidGeoPoint(p) ? p : null
  }, [latitude, longitude])

  const effective = resolveBranchServiceArea({ serviceArea: value ?? undefined, checkout }, vertical, { maxRadiusKm: maxKm })
  const source: 'custom' | 'delivery' | 'default' = value
    ? 'custom'
    : effective.mode === 'delivery'
      ? 'delivery'
      : 'default'
  const radiusKm = effective.shape.type === 'circle' ? effective.shape.radiusKm : 0
  // What is being typed ("", "0", "0.") is not always a radius yet.
  const [typedRadius, setTypedRadius] = useState<string | null>(null)

  const setCustom = (patch: Partial<{ mode: ServiceAreaMode; radiusKm: number }>) => {
    const base = value ?? effective
    const currentRadius = base.shape.type === 'circle' ? base.shape.radiusKm : radiusKm
    const nextRadius = Math.min(Math.max(patch.radiusKm ?? currentRadius, MIN_KM), maxKm)
    onChange({ ...base, mode: patch.mode ?? base.mode, shape: { type: 'circle', radiusKm: nextRadius } })
  }

  return (
    <div className="space-y-5" data-testid="service-area-editor">
      <ChoiceRow
        legend={t('branchEdit.serviceArea.source')}
        value={value ? 'custom' : 'default'}
        options={[
          { value: 'default', label: t('serviceArea.useDefault', { vertical: tVerticals(`labels.${vertical.key}`) }) },
          { value: 'custom', label: t('serviceArea.custom') },
        ]}
        onChange={(next) => (next === 'custom' ? setCustom({}) : onChange(null))}
      />

      {value && (
        <>
          <ChoiceRow
            legend={t('serviceArea.mode')}
            value={value.mode}
            options={MODES.map((mode) => ({ value: mode, label: t(`serviceArea.modes.${mode}`) }))}
            onChange={(mode) => setCustom({ mode: mode as ServiceAreaMode })}
          />
          <div className="max-w-xs">
            <Input
              id="service-area-radius"
              type="number"
              inputMode="decimal"
              dir="ltr"
              min={MIN_KM}
              max={maxKm}
              step="any"
              label={t('serviceArea.radiusKm')}
              hint={t('serviceArea.maxRadiusHint', { max: maxKm })}
              value={typedRadius ?? (value.shape.type === 'circle' ? value.shape.radiusKm : '')}
              onChange={(e) => {
                setTypedRadius(e.target.value)
                const n = parseFloat(e.target.value)
                if (n >= MIN_KM) setCustom({ radiusKm: n })
              }}
              onBlur={() => setTypedRadius(null)}
            />
          </div>
        </>
      )}

      <p className="text-sm text-[var(--fg-secondary)]" data-testid="service-area-summary">
        {t('serviceArea.effective', {
          mode: t(`serviceArea.modes.${effective.mode}`),
          radius: radiusKm,
          source: t(`serviceArea.sources.${source}`),
        })}
      </p>

      {center ? (
        <MapViewLazy
          center={center}
          markers={[{ id: 'branch', position: center, emoji: vertical.emoji }]}
          circles={[{ id: 'area', center, radiusKm, mode: effective.mode }]}
          fitToCircle
          scrollWheelZoom={false}
          ariaLabel={t('serviceArea.mapAria')}
          className="h-64 w-full overflow-hidden rounded-xl border border-[var(--border)]"
        />
      ) : (
        <p className="text-sm text-[var(--fg-muted)]">{t('serviceArea.noLocation')}</p>
      )}
    </div>
  )
}
