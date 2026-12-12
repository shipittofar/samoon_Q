'use client'

/** Side panel: what is selected (or the floor itself), and its settings. */
import type { Dispatch, ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowDown, ArrowUp, Copy, RotateCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import type { FloorPlanLimits, PlanArea, PlanFixture, PlanFloor, PlanTable, TableKind } from '@/types/floor-plan'
import { FLOOR_PLAN_CHOICES } from '@/services/floor-plan.service'
import { useFloorPlanDefaults } from '@/hooks/floor-plans'
import { findItem, floorStats, type EditorAction, type EditorState, type ItemPatch, type ItemRef, type LayoutIssue } from '@/lib/floor-plan/editor'
import { CheckField, NumberField, SelectField, TextField } from './fields'

export function Inspector({ state, floor, dispatch, readOnly, limits, issues, onRemoveFloor, tableExtra, floorExtra }: {
  state: EditorState
  floor: PlanFloor
  dispatch: Dispatch<EditorAction>
  readOnly: boolean
  limits: FloorPlanLimits
  issues: LayoutIssue[]
  onRemoveFloor: () => void
  /** Shown under a selected table's settings (its QR code). */
  tableExtra?: (table: PlanTable) => ReactNode
  /** Shown under the floor's own settings (its picture). */
  floorExtra?: ReactNode
}) {
  const t = useTranslations('console.floorPlan')
  const { fixture_kinds: fixtureKinds } = useFloorPlanDefaults()
  const update = (ref: ItemRef, patch: ItemPatch) => dispatch({ type: 'update', ref, patch })
  const [size0, size1] = limits.shape_size

  if (state.selection.length > 1) {
    return (
      <div className="space-y-3">
        <p className="text-sm font-medium text-[var(--fg)]">{t('selectedCount', { count: state.selection.length })}</p>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" leftIcon={<Copy className="h-4 w-4" />} onClick={() => dispatch({ type: 'duplicate' })}>{t('duplicate')}</Button>
            <Button size="sm" variant="secondary" leftIcon={<RotateCw className="h-4 w-4" />} onClick={() => dispatch({ type: 'rotate', by: 90 })}>{t('rotate90')}</Button>
            <Button size="sm" variant="destructive" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => dispatch({ type: 'delete' })}>{t('delete')}</Button>
          </div>
        )}
        <p className="text-xs text-[var(--fg-muted)]">{t('multiHint')}</p>
      </div>
    )
  }

  const ref = state.selection[0]
  const item = ref ? findItem(floor, ref) : undefined

  const sizeFields = (s: { width: number; height: number; rotation?: number }, r: ItemRef) => (
    <div className="grid grid-cols-3 gap-2">
      <NumberField label={t('width')} suffix="cm" value={s.width} min={size0} max={size1} disabled={readOnly} onCommit={(width) => update(r, { width })} />
      <NumberField label={t('height')} suffix="cm" value={s.height} min={size0} max={size1} disabled={readOnly} onCommit={(height) => update(r, { height })} />
      {s.rotation !== undefined && (
        <NumberField label={t('rotation')} suffix="°" value={s.rotation} min={0} max={359} disabled={readOnly} onCommit={(rotation) => update(r, { rotation })} />
      )}
    </div>
  )

  const actions = !readOnly && (
    <div className="flex flex-wrap gap-2 pt-1">
      <Button size="sm" variant="secondary" leftIcon={<Copy className="h-4 w-4" />} onClick={() => dispatch({ type: 'duplicate' })}>{t('duplicate')}</Button>
      <Button size="sm" variant="destructive" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => dispatch({ type: 'delete' })}>{t('delete')}</Button>
    </div>
  )

  if (ref?.kind === 'table' && item) {
    const table = item as PlanTable
    const issue = issues.find((i) => 'ref' in i && i.ref?.id === table.id)
    const codeError = issue?.code === 'duplicateCode' ? t('issues.duplicateCode', { code: table.code })
      : issue?.code === 'emptyCode' ? t('issues.emptyCode')
        : issue?.code === 'badCode' ? t('issues.badCode') : undefined
    const [party0, party1] = limits.party
    const setKind = (kind: TableKind) =>
      update(ref, kind === 'seat' ? { kind, seats: 1, min_party: 1, max_party: 1, shape: 'round' } : { kind })
    return (
      <div className="space-y-3">
        <p className="text-sm font-semibold text-[var(--fg)]">{t(table.kind === 'seat' ? 'seat' : 'table')}</p>
        <div className="grid grid-cols-2 gap-2">
          <TextField label={t('code')} value={table.code} maxLength={16} dirLtr disabled={readOnly} error={codeError} onCommit={(code) => update(ref, { code: code.trim() })} />
          <TextField label={t('name')} value={table.name} maxLength={60} disabled={readOnly} onCommit={(name) => update(ref, { name })} />
          <SelectField label={t('kind')} value={table.kind} disabled={readOnly} onChange={setKind}
            options={FLOOR_PLAN_CHOICES.table_kinds.map((k) => ({ value: k, label: t(`kinds.${k}`) }))} />
          <SelectField label={t('shape')} value={table.shape} disabled={readOnly || table.kind === 'seat'}
            onChange={(shape) => update(ref, shape === 'round' ? { shape, height: table.width } : { shape })}
            options={FLOOR_PLAN_CHOICES.table_shapes.map((s) => ({ value: s, label: t(`shapes.${s}`) }))} />
        </div>
        {table.kind === 'table' && (
          <div className="grid grid-cols-3 gap-2">
            <NumberField label={t('seats')} value={table.seats} min={limits.seats[0]} max={limits.seats[1]} disabled={readOnly}
              onCommit={(seats) => update(ref, {
                seats,
                // Follow the chairs unless the range was set by hand.
                max_party: table.max_party === table.seats ? seats : Math.max(table.max_party, table.min_party),
              })} />
            <NumberField label={t('minParty')} value={table.min_party} min={party0} max={party1} disabled={readOnly} onCommit={(min_party) => update(ref, { min_party })} />
            <NumberField label={t('maxParty')} value={table.max_party} min={party0} max={party1} disabled={readOnly} onCommit={(max_party) => update(ref, { max_party })} />
          </div>
        )}
        {issue?.code === 'partyRange' && <p className="text-xs text-[var(--danger-text)]" role="alert">{t('issues.partyRange')}</p>}
        <CheckField label={t('bookable')} hint={t('bookableHint')} checked={table.bookable} disabled={readOnly} onChange={(bookable) => update(ref, { bookable })} />
        {floor.areas.length > 0 && (
          <SelectField label={t('area')} value={table.area_id ?? ''} disabled={readOnly}
            onChange={(v) => update(ref, { area_id: v || null })}
            options={[{ value: '', label: t('noArea') }, ...floor.areas.map((a) => ({ value: a.id, label: a.name || t('area') }))]} />
        )}
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-[var(--fg-muted)]">{t('tagsLabel')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {FLOOR_PLAN_CHOICES.table_tags.map((tag) => {
              const on = table.tags.includes(tag)
              return (
                <button key={tag} type="button" disabled={readOnly} aria-pressed={on}
                  onClick={() => update(ref, { tags: on ? table.tags.filter((x) => x !== tag) : [...table.tags, tag] })}
                  className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]' : 'border-[var(--border)] text-[var(--fg-muted)]'} disabled:opacity-60`}>
                  {t(`tags.${tag}`)}
                </button>
              )
            })}
          </div>
        </fieldset>
        {sizeFields(table, ref)}
        {actions}
        {tableExtra?.(table)}
      </div>
    )
  }

  if (ref?.kind === 'fixture' && item) {
    const fixture = item as PlanFixture
    return (
      <div className="space-y-3">
        <p className="text-sm font-semibold text-[var(--fg)]">{t(`fixtures.${fixture.kind}`)}</p>
        <SelectField label={t('kind')} value={fixture.kind} disabled={readOnly} onChange={(kind) => update(ref, { kind })}
          options={FLOOR_PLAN_CHOICES.fixture_kinds
            // What the platform offers, plus this fixture's own kind if it no longer does.
            .filter((k) => k === fixture.kind || fixtureKinds.includes(k))
            .map((k) => ({ value: k, label: t(`fixtures.${k}`) }))} />
        <TextField label={t('label')} value={fixture.label} maxLength={60} disabled={readOnly} onCommit={(label) => update(ref, { label })} />
        {sizeFields(fixture, ref)}
        {actions}
      </div>
    )
  }

  if (ref?.kind === 'area' && item) {
    const area = item as PlanArea
    const nameMissing = issues.some((i) => i.code === 'emptyName' && i.ref?.id === area.id)
    return (
      <div className="space-y-3">
        <p className="text-sm font-semibold text-[var(--fg)]">{t('area')}</p>
        <TextField label={t('name')} value={area.name} maxLength={60} disabled={readOnly} error={nameMissing ? t('issues.emptyName') : undefined} onCommit={(name) => update(ref, { name })} />
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-medium text-[var(--fg-muted)]">
            {t('color')}
            <input type="color" className="h-9 w-14 rounded border border-[var(--border-input)]" disabled={readOnly}
              value={area.color || '#6366f1'} onChange={(e) => update(ref, { color: e.target.value })} />
          </label>
          {area.color && !readOnly && (
            <Button size="sm" variant="ghost" onClick={() => update(ref, { color: '' })}>{t('defaultColor')}</Button>
          )}
        </div>
        {sizeFields(area, ref)}
        <p className="text-xs text-[var(--fg-muted)]">
          {t('areaTables', { count: floor.tables.filter((x) => x.area_id === area.id).length })}
        </p>
        {actions}
      </div>
    )
  }

  // Nothing selected: the floor itself.
  const stats = floorStats(floor)
  const i = state.floors.indexOf(floor)
  const [f0, f1] = limits.floor_size
  const nameMissing = issues.some((x) => x.code === 'emptyName' && x.floorId === floor.id && !x.ref)
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-[var(--fg)]">{t('floorSettings')}</p>
      <TextField label={t('floorName')} value={floor.name} maxLength={60} disabled={readOnly} error={nameMissing ? t('issues.emptyName') : undefined}
        onCommit={(name) => dispatch({ type: 'updateFloor', patch: { name } })} />
      <div className="grid grid-cols-3 gap-2">
        <NumberField label={t('level')} value={floor.level} min={limits.level[0]} max={limits.level[1]} disabled={readOnly}
          onCommit={(level) => dispatch({ type: 'updateFloor', patch: { level } })} />
        <NumberField label={t('floorWidth')} suffix="m" scale={100} step={0.1} value={floor.width_cm} min={f0} max={f1} disabled={readOnly}
          onCommit={(width_cm) => dispatch({ type: 'updateFloor', patch: { width_cm } })} />
        <NumberField label={t('floorDepth')} suffix="m" scale={100} step={0.1} value={floor.height_cm} min={f0} max={f1} disabled={readOnly}
          onCommit={(height_cm) => dispatch({ type: 'updateFloor', patch: { height_cm } })} />
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--surface-sunken)] p-2 text-center">
        {[['statTables', stats.tables], ['statSeats', stats.seats], ['statBookable', stats.bookableSeats]].map(([k, v]) => (
          <div key={k as string}>
            <dt className="text-[11px] text-[var(--fg-muted)]">{t(k as string)}</dt>
            <dd className="text-base font-semibold text-[var(--fg)]">{v}</dd>
          </div>
        ))}
      </dl>
      {floorExtra}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" leftIcon={<ArrowUp className="h-4 w-4" />} disabled={i <= 0} onClick={() => dispatch({ type: 'moveFloor', by: -1 })}>{t('moveFloorUp')}</Button>
          <Button size="sm" variant="secondary" leftIcon={<ArrowDown className="h-4 w-4" />} disabled={i >= state.floors.length - 1} onClick={() => dispatch({ type: 'moveFloor', by: 1 })}>{t('moveFloorDown')}</Button>
          <Button size="sm" variant="destructive" leftIcon={<Trash2 className="h-4 w-4" />} onClick={onRemoveFloor}>{t('removeFloor')}</Button>
        </div>
      )}
      <p className="text-xs text-[var(--fg-muted)]">{readOnly ? t('selectHintReadOnly') : t('selectHint')}</p>
    </div>
  )
}
