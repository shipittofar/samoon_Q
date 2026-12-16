'use client'

/**
 * The floor plan editor of one branch: floors as tabs, a palette, the canvas
 * and an inspector. Edits stay in the browser (and a local draft, in case the
 * tab closes) until Save sends the whole layout with the version it started
 * from; a save that someone else beat is refused, never merged silently.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useDateTime } from '@/i18n/hooks'
import toast from 'react-hot-toast'
import {
  AlertTriangle, Copy, Grid3x3, LayoutTemplate, Layers, Maximize2, Plus, Printer, Redo2, RotateCw, Save, Trash2, Undo2,
  ZoomIn, ZoomOut,
} from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { cn } from '@/utils'
import { useMediaQuery } from '@/hooks/client'
import type { ConsoleFloorPlan, FloorPlanSave, PlanFixture, PlanFloor, PlanTable } from '@/types/floor-plan'
import { floorPlanErrorCode } from '@/services/floor-plan.service'
import { apiErrorMessage } from '@/services/superadmin.service'
import { currentFloor, editorReducer, initialState, layoutIssues, type ItemRef, type LayoutIssue } from '@/lib/floor-plan/editor'
import { clearDraft, readDraft, writeDraft } from '@/lib/floor-plan/draft'
import { FloorCanvas } from './FloorCanvas'
import { Inspector } from './Inspector'
import { Palette } from './Palette'
import { CopyLayoutDialog } from './CopyLayoutDialog'
import { TemplatePicker } from './TemplatePicker'
import { TableQrSection } from './TableQr'
import { FloorBackgroundSection } from './FloorBackgroundSection'
import { useRegenerateTableQr, useTableQrCodes } from '@/hooks/floor-plans'

const GRIDS = [10, 25, 50, 100]
const ZOOM_MIN = 0.05
const ZOOM_MAX = 4

/** What a save sends: the layout without fields only the server adds. */
export function toSaveBody(version: number, floors: PlanFloor[]): FloorPlanSave {
  return {
    version,
    floors: floors.map((f) => ({ ...f, tables: f.tables.map(({ fits: _fits, ...t }) => t) })),
  }
}

function typingIn(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

export function FloorPlanEditor({ branchId, branchName, plan, save, onDirtyChange, onReload }: {
  branchId: string
  branchName: string
  plan: ConsoleFloorPlan
  save: (body: FloorPlanSave) => Promise<ConsoleFloorPlan>
  onDirtyChange?: (dirty: boolean) => void
  /** Load the server's layout again (after a conflict). */
  onReload: () => void
}) {
  const t = useTranslations('console.floorPlan')
  const dt = useDateTime()
  const [state, dispatch] = useReducer(editorReducer, plan.floors, initialState)
  const [version, setVersion] = useState(plan.version)
  // The tables as last saved: only those have a printed code.
  const [savedFloors, setSavedFloors] = useState(plan.floors)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [grid, setGrid] = useState(50)
  const [snapOn, setSnapOn] = useState(true)
  const [zoom, setZoom] = useState(0.5)
  const [draft, setDraft] = useState<ReturnType<typeof readDraft>>(null)
  const wide = useMediaQuery('(min-width: 768px)')
  const readOnly = !plan.can_edit || !wide
  const floor = currentFloor(state)
  const issues = useMemo(() => layoutIssues(state.floors, plan.limits.tables), [state.floors, plan.limits.tables])
  const scroller = useRef<HTMLDivElement>(null)
  const savedTableIds = useMemo(() => new Set(savedFloors.flatMap((f) => f.tables.map((x) => x.id))), [savedFloors])
  const qrCodes = useTableQrCodes(branchId, savedTableIds.size > 0)
  const regenerate = useRegenerateTableQr(branchId)
  const printHref = (query: string) => `/console/reservations/floor-plan/print?branch=${encodeURIComponent(branchId)}&${query}`
  const selectedSavedTables = state.selection.filter((s) => s.kind === 'table' && savedTableIds.has(s.id)).map((s) => s.id)
  const toolbarPrintHref = selectedSavedTables.length
    ? printHref(`tables=${selectedSavedTables.join(',')}`)
    : printHref(floor && savedFloors.some((f) => f.id === floor.id) ? `floor=${floor.id}` : 'floor=all')

  useEffect(() => onDirtyChange?.(state.dirty), [state.dirty, onDirtyChange])
  // Read only in the browser (no storage on the server render).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(readDraft(branchId, plan)), [branchId])

  // Keep unsaved work if the tab closes; warn before leaving.
  useEffect(() => {
    if (!state.dirty) return
    const id = setTimeout(() => writeDraft(branchId, version, state.floors), 600)
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      clearTimeout(id)
      window.removeEventListener('beforeunload', warn)
    }
  }, [state.dirty, state.floors, branchId, version])

  // Fit the floor to its panel when it shows, changes size, or the panel
  // resizes; after a manual zoom only the floor's own changes refit.
  const userZoomed = useRef(false)
  const fit = useCallback(() => {
    const box = scroller.current
    if (!box || !floor) return
    const z = Math.min((box.clientWidth - 24) / floor.width_cm, (Math.max(box.clientHeight, 360) - 24) / floor.height_cm)
    setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)))
  }, [floor])
  const zoomBy = (factor: number) => {
    userZoomed.current = true
    setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * factor)))
  }
  const fitNow = () => {
    userZoomed.current = false
    fit()
  }
  const fittedFor = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (floor && fittedFor.current !== `${floor.id}:${floor.width_cm}:${floor.height_cm}`) {
      fittedFor.current = `${floor.id}:${floor.width_cm}:${floor.height_cm}`
      userZoomed.current = false
      fit()
    }
  }, [floor, fit])
  const fitRef = useRef(fit)
  useEffect(() => {
    fitRef.current = fit
  }, [fit])
  const hasFloor = !!floor
  useEffect(() => {
    const box = scroller.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      if (!userZoomed.current) fitRef.current()
    })
    ro.observe(box)
    return () => ro.disconnect()
  }, [hasFloor])

  const doSave = useCallback(async () => {
    if (saving || readOnly || issues.length || !state.dirty) return
    setSaving(true)
    try {
      const saved = await save(toSaveBody(version, state.floors))
      setVersion(saved.version)
      setSavedFloors(saved.floors)
      dispatch({ type: 'saved', floors: saved.floors })
      clearDraft(branchId)
      toast.success(t('saved'))
    } catch (err) {
      if (floorPlanErrorCode(err) === 'floor_plan_version_conflict') setConflict(true)
      else toast.error(apiErrorMessage(err, t('saveFailed')))
    } finally {
      setSaving(false)
    }
  }, [saving, readOnly, issues.length, state.dirty, state.floors, save, version, branchId, t])

  // Keyboard: only when not typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typingIn(e.target) || copyOpen || confirmRemove) return
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (mod && key === 's') {
        e.preventDefault()
        void doSave()
        return
      }
      // With a dialog open (a table's QR code), keys must not change the plan behind it.
      if (readOnly || document.querySelector('[role="dialog"][aria-modal="true"]')) return
      const step = e.altKey || !snapOn ? 1 : grid
      const moves: Record<string, [number, number]> = {
        arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step],
      }
      if (moves[key] && state.selection.length) {
        e.preventDefault()
        dispatch({ type: 'nudge', dx: moves[key][0], dy: moves[key][1] })
      } else if ((key === 'delete' || key === 'backspace') && state.selection.length) {
        e.preventDefault()
        dispatch({ type: 'delete' })
      } else if (mod && key === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
      } else if (mod && key === 'y') {
        e.preventDefault()
        dispatch({ type: 'redo' })
      } else if (mod && key === 'd') {
        e.preventDefault()
        dispatch({ type: 'duplicate' })
      } else if (mod && key === 'c' && state.selection.length) {
        dispatch({ type: 'copy' })
      } else if (mod && key === 'v') {
        dispatch({ type: 'paste' })
      } else if (mod && key === 'a' && floor) {
        e.preventDefault()
        dispatch({
          type: 'select',
          items: [
            ...floor.tables.map((x) => ({ kind: 'table' as const, id: x.id })),
            ...floor.fixtures.map((x) => ({ kind: 'fixture' as const, id: x.id })),
          ],
        })
      } else if (key === 'escape') {
        dispatch({ type: 'select', items: [] })
      } else if (key === 'r' && !mod && state.selection.length) {
        dispatch({ type: 'rotate', by: e.shiftKey ? -15 : 15 })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [doSave, readOnly, snapOn, grid, state.selection.length, floor, copyOpen, confirmRemove])

  const fixtureLabel = useCallback((f: PlanFixture) => f.label || t(`fixtures.${f.kind}`), [t])
  const tableLabel = useCallback(
    (x: PlanTable) => t('tableAria', { code: x.code, seats: x.seats }),
    [t],
  )

  const goToIssue = (issue: LayoutIssue) => {
    if (!('floorId' in issue)) return
    dispatch({ type: 'selectFloor', floorId: issue.floorId })
    if (issue.ref) dispatch({ type: 'select', items: [issue.ref as ItemRef] })
  }

  const issueText = (issue: LayoutIssue) => {
    switch (issue.code) {
      case 'duplicateCode': return t('issues.duplicateCode', { code: issue.value })
      case 'badCode': return t('issues.badCode')
      case 'emptyCode': return t('issues.emptyCode')
      case 'partyRange': return t('issues.partyRange')
      case 'emptyName': return t('issues.emptyName')
      case 'tooManyTables': return t('issues.tooManyTables', { max: issue.max })
    }
  }

  const savedAt = plan.updated_at && version === plan.version
    ? dt.format(plan.updated_at, 'dateTime')
    : null

  return (
    <div className="space-y-3">
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-subtle)] p-3 text-sm text-[var(--warning-text)]">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{t('conflict')}</span>
          <Button size="sm" variant="secondary" onClick={() => { clearDraft(branchId); onReload() }}>{t('reload')}</Button>
        </div>
      )}
      {draft && !readOnly && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
          <span className="flex-1 text-[var(--fg)]">
            {t('draftFound', { when: dt.format(draft.at, 'dateTime') })}
          </span>
          <Button size="sm" onClick={() => { dispatch({ type: 'replace', floors: draft.floors }); setDraft(null) }}>
            {t('restoreDraft')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { clearDraft(branchId); setDraft(null) }}>{t('discardDraft')}</Button>
        </div>
      )}
      {!plan.can_edit ? (
        <p className="rounded-xl bg-[var(--surface-sunken)] p-3 text-sm text-[var(--fg-muted)]">{t('viewOnly')}</p>
      ) : !wide ? (
        <p className="rounded-xl bg-[var(--surface-sunken)] p-3 text-sm text-[var(--fg-muted)]">{t('smallScreen')}</p>
      ) : null}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2" role="toolbar" aria-label={t('toolbar')}>
        {!readOnly && (
          <>
            <Button size="icon-sm" variant="ghost" aria-label={t('undo')} title={`${t('undo')} (Ctrl+Z)`} disabled={!state.past.length} onClick={() => dispatch({ type: 'undo' })}><Undo2 className="h-4 w-4" /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={t('redo')} title={`${t('redo')} (Ctrl+Y)`} disabled={!state.future.length} onClick={() => dispatch({ type: 'redo' })}><Redo2 className="h-4 w-4" /></Button>
            <span className="mx-1 h-6 w-px bg-[var(--border)]" aria-hidden="true" />
            <Button size="icon-sm" variant="ghost" aria-label={t('duplicate')} title={`${t('duplicate')} (Ctrl+D)`} disabled={!state.selection.length} onClick={() => dispatch({ type: 'duplicate' })}><Copy className="h-4 w-4" /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={t('rotate15')} title={`${t('rotate15')} (R)`} disabled={!state.selection.length} onClick={() => dispatch({ type: 'rotate', by: 15 })}><RotateCw className="h-4 w-4" /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={t('delete')} title={`${t('delete')} (Del)`} disabled={!state.selection.length} onClick={() => dispatch({ type: 'delete' })}><Trash2 className="h-4 w-4" /></Button>
            <span className="mx-1 h-6 w-px bg-[var(--border)]" aria-hidden="true" />
          </>
        )}
        <Button size="icon-sm" variant="ghost" aria-label={t('zoomOut')} onClick={() => zoomBy(1 / 1.25)}><ZoomOut className="h-4 w-4" /></Button>
        <span className="w-12 text-center text-xs tabular-nums text-[var(--fg-muted)]" dir="ltr" aria-live="polite">{Math.round(zoom * 100)}%</span>
        <Button size="icon-sm" variant="ghost" aria-label={t('zoomIn')} onClick={() => zoomBy(1.25)}><ZoomIn className="h-4 w-4" /></Button>
        <Button size="icon-sm" variant="ghost" aria-label={t('fit')} title={t('fit')} onClick={fitNow}><Maximize2 className="h-4 w-4" /></Button>
        <span className="mx-1 h-6 w-px bg-[var(--border)]" aria-hidden="true" />
        <label className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
          <Grid3x3 className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">{t('gridSize')}</span>
          <select className="h-8 rounded-lg border border-[var(--border-input)] bg-[var(--card)] px-1.5 text-xs text-[var(--fg)]" value={grid} onChange={(e) => setGrid(Number(e.target.value))} aria-label={t('gridSize')}>
            {GRIDS.map((g) => <option key={g} value={g}>{g} cm</option>)}
          </select>
        </label>
        {!readOnly && (
          <label className="flex items-center gap-1.5 text-xs text-[var(--fg)]">
            <input type="checkbox" className="h-4 w-4" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} />
            {t('snap')}
          </label>
        )}
        <div className="ms-auto flex items-center gap-2">
          <span className="text-xs text-[var(--fg-muted)]" aria-live="polite">
            {state.dirty ? t('unsaved') : savedAt ? t('savedAt', { when: savedAt }) : version === 0 ? t('notSavedYet') : t('allSaved')}
          </span>
          {savedTableIds.size > 0 && (
            <Link href={toolbarPrintHref} title={state.dirty ? t('qr.printsSaved') : undefined}>
              <Button size="sm" variant="secondary" leftIcon={<Printer className="h-4 w-4" />}>
                {selectedSavedTables.length ? t('qr.printSelected', { count: selectedSavedTables.length }) : t('qr.printAll')}
              </Button>
            </Link>
          )}
          {plan.can_edit && (
            <Button size="sm" variant="secondary" leftIcon={<Layers className="h-4 w-4" />}
              disabled={state.dirty || version === 0 || !state.floors.length}
              title={state.dirty ? t('copy.saveFirst') : undefined}
              onClick={() => setCopyOpen(true)}>
              {t('copy.open')}
            </Button>
          )}
          {!readOnly && (
            <Button size="sm" leftIcon={<Save className="h-4 w-4" />} loading={saving} disabled={!state.dirty || issues.length > 0}
              title="Ctrl+S" onClick={() => void doSave()}>
              {t('save')}
            </Button>
          )}
        </div>
      </div>

      {issues.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-3 text-sm text-[var(--danger-text)]" aria-label={t('issuesTitle')}>
          {issues.slice(0, 6).map((issue, i) => (
            <li key={i}>
              <button type="button" className="text-start underline-offset-2 hover:underline" onClick={() => goToIssue(issue)}>{issueText(issue)}</button>
            </li>
          ))}
          {issues.length > 6 && <li>{t('moreIssues', { count: issues.length - 6 })}</li>}
        </ul>
      )}

      {/* Floors */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t('floors')}>
        {state.floors.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={f.id === state.floorId}
            onClick={() => dispatch({ type: 'selectFloor', floorId: f.id })}
            className={cn('rounded-lg px-3 py-1.5 text-sm', f.id === state.floorId ? 'bg-[var(--accent)] text-[var(--accent-fg)]' : 'bg-[var(--card)] text-[var(--fg-secondary)] border border-[var(--border)] hover:bg-[var(--card-hover)]')}>
            {f.name || t('untitledFloor')}
          </button>
        ))}
        {!readOnly && state.floors.length < plan.limits.floors && (
          <Button size="sm" variant="ghost" leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => dispatch({ type: 'addFloor', name: state.floors.length ? t('floorN', { n: state.floors.length + 1 }) : t('groundFloor') })}>
            {t('addFloor')}
          </Button>
        )}
        {!readOnly && state.floors.length > 0 && state.floors.length < plan.limits.floors && (
          <Button size="sm" variant="ghost" leftIcon={<LayoutTemplate className="h-4 w-4" />} onClick={() => setTemplatesOpen(true)}>
            {t('templates.open')}
          </Button>
        )}
      </div>

      {!floor ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--border-strong)] p-10 text-center">
          <Layers className="h-8 w-8 text-[var(--fg-muted)]" aria-hidden="true" />
          <p className="max-w-md text-sm text-[var(--fg-muted)]">{readOnly ? t('emptyReadOnly') : t('empty')}</p>
          {!readOnly && (
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => dispatch({ type: 'addFloor', name: t('groundFloor') })}>
                {t('addFirstFloor')}
              </Button>
              <Button size="sm" variant="secondary" leftIcon={<LayoutTemplate className="h-4 w-4" />} onClick={() => setTemplatesOpen(true)}>
                {t('templates.start')}
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className={cn('grid gap-3 lg:grid-cols-[1fr_300px]', !readOnly && 'xl:grid-cols-[220px_1fr_300px]')}>
          {!readOnly && (
            <aside className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 lg:col-span-2 xl:col-span-1 xl:max-h-[72vh] xl:overflow-y-auto" aria-label={t('palette')}>
              <Palette dispatch={dispatch} disabled={readOnly} />
            </aside>
          )}
          <div ref={scroller} dir="ltr" className="min-h-[360px] overflow-auto rounded-xl border border-[var(--border)] bg-[var(--surface-sunken)] p-3 lg:h-[72vh]">
            <FloorCanvas floor={floor} state={state} dispatch={dispatch} zoom={zoom} grid={grid} snapOn={snapOn}
              readOnly={readOnly} fixtureLabel={fixtureLabel} tableLabel={tableLabel} />
          </div>
          <aside className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 lg:max-h-[72vh] lg:overflow-y-auto" aria-label={t('inspector')}>
            <Inspector state={state} floor={floor} dispatch={dispatch} readOnly={readOnly} limits={plan.limits} issues={issues}
              onRemoveFloor={() => setConfirmRemove(true)}
              floorExtra={<FloorBackgroundSection floor={floor} branchId={branchId} dispatch={dispatch} readOnly={readOnly} limits={plan.limits} />}
              tableExtra={(table) => (
                <TableQrSection
                  key={table.id}
                  row={qrCodes.data?.find((r) => r.table_id === table.id)}
                  saved={savedTableIds.has(table.id)}
                  loading={qrCodes.isLoading}
                  canManage={plan.can_edit}
                  printHref={printHref(`tables=${table.id}`)}
                  regenerating={regenerate.isPending && regenerate.variables === table.id}
                  onRegenerate={() => regenerate.mutate(table.id, {
                    onSuccess: () => toast.success(t('qr.regenerated')),
                    onError: (err) => toast.error(apiErrorMessage(err, t('qr.regenerateFailed'))),
                  })}
                />
              )} />
          </aside>
        </div>
      )}
      {!readOnly && floor && <p className="text-xs text-[var(--fg-muted)]">{t('shortcuts')}</p>}

      <Modal open={confirmRemove} onClose={() => setConfirmRemove(false)} title={t('removeFloor')} size="sm">
        <p className="text-sm text-[var(--fg)]">
          {t('removeFloorConfirm', { name: floor?.name ?? '', tables: floor?.tables.length ?? 0 })}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => setConfirmRemove(false)}>{t('cancel')}</Button>
          <Button size="sm" variant="destructive" onClick={() => { dispatch({ type: 'removeFloor' }); setConfirmRemove(false) }}>{t('removeFloor')}</Button>
        </div>
      </Modal>
      {plan.can_edit && (
        <CopyLayoutDialog open={copyOpen} onClose={() => setCopyOpen(false)} branchId={branchId} branchName={branchName} />
      )}
      {!readOnly && (
        <TemplatePicker
          open={templatesOpen} onClose={() => setTemplatesOpen(false)} floors={state.floors}
          canAdd={state.floors.length < plan.limits.floors}
          onPick={(floor) => dispatch({ type: 'addTemplate', floor })}
        />
      )}
    </div>
  )
}
