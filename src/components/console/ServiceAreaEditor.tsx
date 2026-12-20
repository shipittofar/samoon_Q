'use client'

/**
 * ServiceAreaEditor — where a branch serves customers.
 *
 * Every branch serves its whole city (the city's real border) — nothing to
 * choose. Here the owner may only adjust it: draw a part to add (outside the
 * city) or a part to take away (inside it), and say what they offer there
 * (delivery / at the customer's place / customer comes in). The edit is
 * saved as { mode, shape: { type: 'city', add, remove } }; null = the whole
 * city with the default mode. An older circle/polygon stays until replaced.
 */
import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, Loader2, Minus, Plus, RotateCcw, Trash2, Undo2, X } from 'lucide-react'
import { ChoiceRow } from '@/components/admin/tenant-settings-controls'
import { MapViewLazy, type MapAreaPolygon, type MapMarker } from '@/components/maps'
import { Button } from '@/components/ui/Button'
import { useCityAreas } from '@/hooks/city-areas'
import { useTenantVertical } from '@/hooks/verticals'
import { readMapsSettings } from '@/lib/maps/config'
import { isValidGeoPoint, resolveBranchServiceArea, serviceAreaForSave } from '@/lib/geo'
import { normalizeSearch } from '@/components/ui/SearchSelect'
import type { BranchCheckout, BranchServiceArea, GeoPoint, ServiceAreaMode } from '@/types/branch'

const MODES: ServiceAreaMode[] = ['delivery', 'on_site', 'visit_only']
const MIN_PART_POINTS = 3
const MAX_PART_POINTS = 100
const MAX_PARTS = 20
const ADD_COLOR = '#16a34a'
const REMOVE_COLOR = '#dc2626'

type Side = 'add' | 'remove'

export function ServiceAreaEditor({
  value,
  checkout,
  latitude,
  longitude,
  city,
  cityAreaId,
  cityAreaCity,
  onChange,
}: {
  /** The owner's edit; null/undefined → the whole city. */
  value: BranchServiceArea | null | undefined
  checkout: BranchCheckout
  latitude: number | null
  longitude: number | null
  /** The city in the form (may be changed and not saved yet). */
  city: string
  /** The saved city's border id, and that saved city's name. */
  cityAreaId?: number | null
  cityAreaCity?: string
  onChange: (next: BranchServiceArea | null) => void
}) {
  const t = useTranslations('console.serviceArea')
  const vertical = useTenantVertical()
  const maxKm = useMemo(() => readMapsSettings().maxServiceRadiusKm, [])

  const center = useMemo(() => {
    const p = { lat: Number(latitude), lng: Number(longitude) }
    return isValidGeoPoint(p) ? p : null
  }, [latitude, longitude])

  const cityName = city.trim()
  // The border belongs to the saved city; a city changed in the form gets its own after saving.
  const cityChanged = !!cityName && normalizeSearch(cityName) !== normalizeSearch(cityAreaCity ?? '')
  const borders = useCityAreas(cityChanged ? [] : [cityAreaId])
  const border = !cityChanged && cityAreaId ? borders.data?.get(cityAreaId) ?? null : null
  const borderLoading = !cityChanged && !!cityAreaId && borders.isLoading

  const input = { serviceArea: value ?? undefined, checkout, cityArea: border, city: cityName }
  const effective = resolveBranchServiceArea(input, vertical, { maxRadiusKm: maxKm })
  const defaultMode = resolveBranchServiceArea({ ...input, serviceArea: undefined }, vertical, { maxRadiusKm: maxKm }).mode
  const legacy = value && value.shape.type !== 'city' ? value : null
  const edit = value?.shape.type === 'city' ? value.shape : null
  const added = edit?.add ?? []
  const removed = edit?.remove ?? []
  const mode = value?.mode ?? defaultMode

  const save = (next: { mode?: ServiceAreaMode; add?: GeoPoint[][]; remove?: GeoPoint[][] }) => {
    const nextMode = next.mode ?? mode
    const add = next.add ?? added
    const remove = next.remove ?? removed
    // The whole city with the usual mode is no edit at all.
    if (!add.length && !remove.length && nextMode === defaultMode) {
      onChange(null)
      return
    }
    onChange(serviceAreaForSave({ mode: nextMode, shape: { type: 'city', add, remove } }))
  }

  // Drawing a part: one tap per corner.
  const [drawing, setDrawing] = useState<Side | null>(null)
  const [draft, setDraft] = useState<GeoPoint[]>([])
  const startDrawing = (side: Side) => {
    setDrawing(side)
    setDraft([])
  }
  const finishDrawing = () => {
    if (!drawing || draft.length < MIN_PART_POINTS) return
    if (drawing === 'add') save({ add: [...added, draft] })
    else save({ remove: [...removed, draft] })
    setDrawing(null)
    setDraft([])
  }
  const cancelDrawing = () => {
    setDrawing(null)
    setDraft([])
  }

  const canEdit = !!border && !legacy
  const polygons: MapAreaPolygon[] = []
  if (effective.shape.type === 'city' && effective.shape.border) {
    polygons.push({ id: 'city', points: effective.shape.border, mode: effective.mode })
  }
  if (effective.shape.type === 'polygon') polygons.push({ id: 'legacy', points: effective.shape.points, mode: effective.mode })
  added.forEach((part, i) => polygons.push({ id: `add-${i}`, points: part, color: ADD_COLOR, fillOpacity: 0.2 }))
  removed.forEach((part, i) => polygons.push({ id: `remove-${i}`, points: part, color: REMOVE_COLOR, dashed: true, fillOpacity: 0.25 }))
  if (drawing && draft.length >= 2) {
    polygons.push({ id: 'draft', points: draft, color: drawing === 'add' ? ADD_COLOR : REMOVE_COLOR, dashed: true, fillOpacity: 0.1 })
  }
  const markers = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = center ? [{ id: 'branch', position: center, emoji: vertical.emoji }] : []
    draft.forEach((p, i) => out.push({ id: `corner-${i}`, position: p, emoji: '•', label: String(i + 1) }))
    return out
  }, [center, vertical.emoji, draft])

  const summary = (() => {
    if (effective.shape.type === 'circle') {
      return t('summaryCircle', { mode: t(`modes.${effective.mode}`), radius: effective.shape.radiusKm })
    }
    if (effective.shape.type === 'polygon') return t('summaryDrawn', { mode: t(`modes.${effective.mode}`) })
    return t('summaryCity', {
      mode: t(`modes.${effective.mode}`),
      city: effective.shape.name ?? cityName,
      added: added.length,
      removed: removed.length,
    })
  })()

  return (
    <div className="space-y-5" data-testid="service-area-editor">
      <p className="text-sm text-[var(--fg-secondary)]">{t('cityRule')}</p>

      {!cityName && <Note>{t('needCity')}</Note>}
      {cityChanged && <Note>{t('cityChanged', { city: cityName })}</Note>}
      {cityName && !cityChanged && borderLoading && (
        <p className="inline-flex items-center gap-2 text-sm text-[var(--fg-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t('borderLoading')}
        </p>
      )}
      {cityName && !cityChanged && !borderLoading && !border && effective.shape.type === 'circle' && (
        <Note>{t('borderMissing', { city: cityName, radius: effective.shape.radiusKm })}</Note>
      )}

      {legacy && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--warning-border,var(--border))] bg-[var(--warning-subtle,var(--card))] px-4 py-3" data-testid="service-area-legacy">
          <p className="min-w-0 flex-1 basis-60 text-sm text-[var(--fg)]">
            {legacy.shape.type === 'circle' ? t('legacyCircle', { radius: legacy.shape.radiusKm }) : t('legacyDrawn')}
          </p>
          <Button type="button" size="sm" variant="secondary" onClick={() => onChange(mode === defaultMode ? null : { mode, shape: { type: 'city' } })} disabled={!cityName}>
            {t('useWholeCity', { city: cityName || '—' })}
          </Button>
        </div>
      )}

      <ChoiceRow
        legend={t('mode')}
        value={mode}
        options={MODES.map((m) => ({ value: m, label: t(`modes.${m}`) }))}
        onChange={(m) => {
          if (legacy) onChange({ ...legacy, mode: m as ServiceAreaMode })
          else save({ mode: m as ServiceAreaMode })
        }}
      />

      {canEdit && !drawing && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => startDrawing('add')} disabled={added.length >= MAX_PARTS}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('addPart')}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => startDrawing('remove')} disabled={removed.length >= MAX_PARTS}>
              <Minus className="h-4 w-4" aria-hidden="true" />
              {t('removePart')}
            </Button>
            {(added.length > 0 || removed.length > 0) && (
              <Button type="button" size="sm" variant="ghost" onClick={() => save({ add: [], remove: [] })}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t('backToWholeCity')}
              </Button>
            )}
          </div>
          {(added.length > 0 || removed.length > 0) && (
            <ul className="space-y-1.5" data-testid="service-area-parts">
              {added.map((_, i) => (
                <PartRow key={`a${i}`} color={ADD_COLOR} label={t('addedPart', { n: i + 1 })} removeLabel={t('deletePart')} onRemove={() => save({ add: added.filter((_, j) => j !== i) })} />
              ))}
              {removed.map((_, i) => (
                <PartRow key={`r${i}`} color={REMOVE_COLOR} label={t('removedPart', { n: i + 1 })} removeLabel={t('deletePart')} onRemove={() => save({ remove: removed.filter((_, j) => j !== i) })} />
              ))}
            </ul>
          )}
        </div>
      )}

      {drawing && (
        <div className="space-y-2 rounded-xl border border-[var(--border)] p-3" data-testid="service-area-drawing">
          <p className="text-sm text-[var(--fg)]">{t(drawing === 'add' ? 'drawAddHint' : 'drawRemoveHint')}</p>
          <p className="text-xs text-[var(--fg-muted)]">{t('cornerCount', { count: draft.length, min: MIN_PART_POINTS })}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={finishDrawing} disabled={draft.length < MIN_PART_POINTS}>
              <Check className="h-4 w-4" aria-hidden="true" />
              {t('finishPart')}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setDraft((d) => d.slice(0, -1))} disabled={draft.length === 0}>
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              {t('undoCorner')}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={cancelDrawing}>
              <X className="h-4 w-4" aria-hidden="true" />
              {t('cancelPart')}
            </Button>
          </div>
        </div>
      )}

      <p className="text-sm text-[var(--fg-secondary)]" data-testid="service-area-summary">{summary}</p>

      {center ? (
        <MapViewLazy
          center={center}
          markers={markers}
          circles={effective.shape.type === 'circle' ? [{ id: 'area', center, radiusKm: effective.shape.radiusKm, mode: effective.mode }] : []}
          polygons={polygons}
          fitToCircle={effective.shape.type === 'circle'}
          fitMarkersKey={border && cityAreaId ? `border:${cityAreaId}` : undefined}
          fitPoints={border ?? undefined}
          onMapClick={
            drawing
              ? (p) => setDraft((d) => (d.length < MAX_PART_POINTS ? [...d, p] : d))
              : undefined
          }
          scrollWheelZoom={false}
          ariaLabel={t('mapAria')}
          className={`w-full overflow-hidden rounded-xl border border-[var(--border)] ${drawing ? 'h-96 cursor-crosshair' : 'h-80'}`}
        />
      ) : (
        <p className="text-sm text-[var(--fg-muted)]">{t('noLocation')}</p>
      )}
    </div>
  )
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-[var(--border)] bg-[var(--card-hover)] px-4 py-3 text-sm text-[var(--fg-secondary)]" role="status">{children}</p>
}

function PartRow({ color, label, removeLabel, onRemove }: { color: string; label: string; removeLabel: string; onRemove: () => void }) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-sm">
      <span className="inline-flex items-center gap-2">
        <span className="h-3 w-3 rounded-sm" style={{ background: color }} aria-hidden="true" />
        {label}
      </span>
      <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 text-xs text-[var(--danger-text)] hover:underline">
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        {removeLabel}
      </button>
    </li>
  )
}
