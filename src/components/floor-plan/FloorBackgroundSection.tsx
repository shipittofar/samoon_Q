'use client'

/**
 * The floor's picture in the editor: upload or replace it, lay it over the
 * floor, fade it, and choose whether guests and the live floor see it too.
 */
import { useRef, useState, type Dispatch } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { ImagePlus, Maximize2, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import { uploadFloorBackground } from '@/services/floor-plan.service'
import { UPLOAD_POLICIES } from '@/lib/upload-validation'
import { DirectUploadError, toUploadError } from '@/lib/upload-errors'
import { BACKGROUND_OPACITY, fitToFloor, imageAspect, resizeKeepingShape } from '@/lib/floor-plan/background'
import type { EditorAction } from '@/lib/floor-plan/editor'
import type { FloorBackground, FloorPlanLimits, PlanFloor } from '@/types/floor-plan'
import { CheckField, NumberField } from './fields'

const ACCEPT = UPLOAD_POLICIES.floor_plan_background.allowedMimeTypes.join(',')

export function FloorBackgroundSection({ floor, branchId, dispatch, readOnly, limits }: {
  floor: PlanFloor
  branchId: string
  dispatch: Dispatch<EditorAction>
  readOnly: boolean
  limits: FloorPlanLimits
}) {
  const t = useTranslations('console.floorPlan.background')
  const tc = useTranslations('console')
  const format = useFormatter()
  const tenantId = useConsoleTenantId()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bg = floor.background ?? null
  const set = (background: FloorBackground | null) => dispatch({ type: 'updateFloor', patch: { background } })
  const patch = (p: Partial<FloorBackground>) => bg && set({ ...bg, ...p })
  const [, max] = limits.floor_size

  const choose = async (file: File | undefined) => {
    if (!file || !tenantId) return
    setBusy(true)
    setError(null)
    try {
      const { asset_id, url } = await uploadFloorBackground(file, tenantId, branchId)
      // A replacement keeps where the old picture lay; a first one fills the floor.
      const box = bg ?? fitToFloor(floor, await imageAspect(url))
      set({
        asset_id, url, x: box.x, y: box.y, width: box.width, height: box.height,
        opacity: bg?.opacity ?? BACKGROUND_OPACITY.initial, public: bg?.public ?? false,
      })
    } catch (err) {
      const mapped = err instanceof DirectUploadError ? err.uploadError : toUploadError(err)
      setError(tc(mapped.messageKey))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const fit = async () => {
    if (!bg) return
    patch(fitToFloor(floor, await imageAspect(bg.url)))
  }

  return (
    <section className="space-y-2 border-t border-[var(--border)] pt-3" aria-labelledby={`bg-${floor.id}`} data-testid="floor-background">
      <p id={`bg-${floor.id}`} className="text-sm font-semibold text-[var(--fg)]">{t('title')}</p>
      <p className="text-xs text-[var(--fg-muted)]">{t('hint')}</p>
      <input
        ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true"
        data-testid="floor-background-input"
        onChange={(e) => choose(e.target.files?.[0])}
      />
      {bg ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded picture of any size */}
          <img src={bg.url} alt={t('previewAlt', { floor: floor.name })} className="h-24 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-sunken)] object-contain" />
          {!readOnly && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" leftIcon={<RefreshCw className="h-4 w-4" />} loading={busy} onClick={() => input.current?.click()}>{t('replace')}</Button>
              <Button size="sm" variant="secondary" leftIcon={<Maximize2 className="h-4 w-4" />} onClick={fit}>{t('fit')}</Button>
              <Button size="sm" variant="destructive" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => set(null)}>{t('remove')}</Button>
            </div>
          )}
          <label className="flex flex-col gap-1 text-xs font-medium text-[var(--fg-muted)]">
            <span className="flex justify-between">
              {t('opacity')}
              <span className="tabular-nums text-[var(--fg)]">{format.number(bg.opacity / 100, { style: 'percent' })}</span>
            </span>
            <input
              type="range" min={BACKGROUND_OPACITY.min} max={BACKGROUND_OPACITY.max} step={5} value={bg.opacity}
              disabled={readOnly} className="accent-[var(--accent)]"
              onChange={(e) => patch({ opacity: Number(e.target.value) })}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <NumberField label={t('x')} suffix="m" scale={100} step={0.1} value={bg.x} min={0} max={max} disabled={readOnly}
              onCommit={(x) => patch({ x })} />
            <NumberField label={t('y')} suffix="m" scale={100} step={0.1} value={bg.y} min={0} max={max} disabled={readOnly}
              onCommit={(y) => patch({ y })} />
            <NumberField label={t('width')} suffix="m" scale={100} step={0.1} value={bg.width} min={10} max={max} disabled={readOnly}
              onCommit={(width) => patch(resizeKeepingShape(bg, { width }))} />
            <NumberField label={t('height')} suffix="m" scale={100} step={0.1} value={bg.height} min={10} max={max} disabled={readOnly}
              onCommit={(height) => patch(resizeKeepingShape(bg, { height }))} />
          </div>
          <CheckField label={t('public')} hint={t('publicHint')} checked={bg.public} disabled={readOnly}
            onChange={(isPublic) => patch({ public: isPublic })} />
        </>
      ) : (
        !readOnly && (
          <Button size="sm" variant="secondary" leftIcon={<ImagePlus className="h-4 w-4" />} loading={busy} disabled={!tenantId}
            onClick={() => input.current?.click()}>
            {t('add')}
          </Button>
        )
      )}
      {error && <p className="text-xs text-[var(--danger-text)]" role="alert">{error}</p>}
    </section>
  )
}
