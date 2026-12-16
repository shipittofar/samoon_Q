/**
 * Floor plans phase 2: the editor's state (add, move, copy, undo), table
 * codes and chairs, the checks before saving, and the editor screen itself.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import type { ConsoleFloorPlan, PlanFloor, PlanTable } from '@/types/floor-plan'
import {
  currentFloor, editorReducer, freeSpot, initialState, layoutIssues, TABLE_PRESETS, type EditorAction, type EditorState,
} from '@/lib/floor-plan/editor'
import { chairSpots, clampToFloor, corners, nextCode, normalizeAngle, snap, toLocal } from '@/lib/floor-plan/geometry'
import { clearDraft, readDraft, writeDraft } from '@/lib/floor-plan/draft'
import { FLOOR_PLAN_CHOICES, FLOOR_PLAN_LIMITS } from '@/services/floor-plan.service'

const h = vi.hoisted(() => ({
  wide: true, copyOpen: 0, regenerate: vi.fn(),
  defaults: {
    fixture_kinds: ['entrance', 'wc', 'kitchen'],
    print: { size: 'medium', show_branch: true, show_details: true, hint: { fa: '', en: '', ar: '' } },
  },
}))
vi.mock('@/hooks/client', () => ({ useMediaQuery: () => h.wide }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/hooks/floor-plans', () => ({
  useTableQrCodes: (_branch: string, enabled: boolean) => ({
    isLoading: false,
    data: enabled ? [{
      table_id: 'id-A1', code: 'A1', name: '', kind: 'table', seats: 4, floor_id: 'f1', floor_name: 'Ground', area_name: '',
      qr: { code: 'qa1', url: 'https://api.example.com/qr/qa1' },
    }] : undefined,
  }),
  useRegenerateTableQr: () => ({ mutate: h.regenerate, isPending: false, variables: undefined }),
  useFloorPlanDefaults: () => h.defaults,
}))
vi.mock('@/components/floor-plan/CopyLayoutDialog', () => ({
  CopyLayoutDialog: ({ open }: { open: boolean }) => (open ? <div data-testid="copy-dialog" /> : null),
}))

const table = (code: string, over: Partial<PlanTable> = {}): PlanTable => ({
  id: `id-${code}`, area_id: null, kind: 'table', shape: 'square', code, name: '', seats: 4, min_party: 1, max_party: 4,
  bookable: true, tags: [], x: 300, y: 300, width: 90, height: 90, rotation: 0, ...over,
})
const floor = (tables: PlanTable[] = [], id = 'f1'): PlanFloor => ({
  id, name: 'Ground', level: 0, width_cm: 1000, height_cm: 800, areas: [], tables, fixtures: [],
})
const run = (state: EditorState, ...actions: EditorAction[]) => actions.reduce(editorReducer, state)

describe('geometry', () => {
  it('snaps, clamps and turns', () => {
    expect(snap(137, 50)).toBe(150)
    expect(snap(137.4, 1)).toBe(137)
    expect(normalizeAngle(-15)).toBe(345)
    expect(normalizeAngle(375)).toBe(15)
    expect(clampToFloor({ x: -5, y: 900 }, { width_cm: 1000, height_cm: 800 })).toEqual({ x: 0, y: 800 })
    const local = toLocal(10, 0, 90)
    expect(Math.round(local.x)).toBe(0)
    expect(Math.round(local.y)).toBe(-10)
    const c = corners({ x: 0, y: 0, width: 20, height: 10, rotation: 90 }).map((p) => [Math.round(p.x), Math.round(p.y)])
    expect(c).toContainEqual([5, -10])
  })

  it('puts one chair per seat around a table', () => {
    for (const p of TABLE_PRESETS) {
      expect(chairSpots({ ...p })).toHaveLength(p.kind === 'seat' ? 0 : p.seats)
    }
    // A long table for six: two on each long side, one at each end.
    const spots = chairSpots({ kind: 'table', shape: 'rectangle', seats: 6, width: 180, height: 90 })
    expect(spots.filter((s) => s.x < -90)).toHaveLength(1)
    expect(spots.filter((s) => s.y < -45)).toHaveLength(2)
  })

  it('finds the next free code', () => {
    expect(nextCode([floor()], 'T')).toBe('T-01')
    expect(nextCode([floor([table('T-01'), table('t-07')])], 'T')).toBe('T-08')
    expect(nextCode([floor([table('A-1')]), floor([table('A-02')], 'f2')], 'A')).toBe('A-03')
  })
})

describe('editor state', () => {
  it('adds floors and tables with codes, and selects the new one', () => {
    let s = run(initialState(), { type: 'addFloor', name: 'Ground' })
    expect(s.floors).toHaveLength(1)
    s = run(s, { type: 'addTable', preset: TABLE_PRESETS[2] }, { type: 'addTable', preset: TABLE_PRESETS[2] }, { type: 'addTable', preset: TABLE_PRESETS[7] })
    const tables = currentFloor(s)!.tables
    expect(tables.map((t) => t.code)).toEqual(['T-01', 'T-02', 'S-01'])
    expect(tables[2]).toMatchObject({ kind: 'seat', seats: 1, max_party: 1 })
    expect(s.selection).toEqual([{ kind: 'table', id: tables[2].id }])
    expect(s.dirty).toBe(true)
    // The first goes to the floor's centre, the next ones beside it, not on top.
    expect(tables[0]).toMatchObject({ x: 750, y: 500 })
    expect(tables[1]).not.toMatchObject({ x: 750, y: 500 })
    const gap = Math.max(Math.abs(tables[1].x - tables[0].x), Math.abs(tables[1].y - tables[0].y))
    expect(gap).toBeGreaterThanOrEqual(90 + 90)
  })

  it('puts new things on the free spot nearest the centre, or the centre when full', () => {
    expect(freeSpot(floor(), 100, 100)).toEqual({ x: 500, y: 400 })
    const spot = freeSpot(floor([table('A', { x: 500, y: 400 })]), 100, 100)
    expect(spot).not.toEqual({ x: 500, y: 400 })
    const tiny = { ...floor([table('A', { x: 50, y: 50 })]), width_cm: 100, height_cm: 100 }
    expect(freeSpot(tiny, 100, 100)).toEqual({ x: 50, y: 50 })
  })

  it('a drag is one undo step, and undo/redo walk it back and forth', () => {
    const start = initialState([floor([table('A')])])
    const ref = { kind: 'table' as const, id: 'id-A' }
    let s = run(start, { type: 'select', items: [ref] }, { type: 'checkpoint' })
    for (const x of [310, 320, 330]) s = run(s, { type: 'place', positions: [{ ...ref, x, y: 300 }] })
    expect(currentFloor(s)!.tables[0].x).toBe(330)
    s = run(s, { type: 'undo' })
    expect(currentFloor(s)!.tables[0].x).toBe(300)
    s = run(s, { type: 'redo' })
    expect(currentFloor(s)!.tables[0].x).toBe(330)
    expect(run(s, { type: 'undo' }, { type: 'undo' }).floors).toBe(start.floors)
  })

  it('keeps things on the floor', () => {
    const ref = { kind: 'table' as const, id: 'id-A' }
    let s = run(initialState([floor([table('A')])]), { type: 'select', items: [ref] }, { type: 'nudge', dx: 5000, dy: -5000 })
    expect(currentFloor(s)!.tables[0]).toMatchObject({ x: 1000, y: 0 })
    s = run(s, { type: 'updateFloor', patch: { width_cm: 500 } })
    expect(currentFloor(s)!.tables[0].x).toBe(500)
    s = run(s, { type: 'update', ref, patch: { width: 2, rotation: -90 } })
    expect(currentFloor(s)!.tables[0]).toMatchObject({ width: 10, rotation: 270 })
  })

  it('duplicates, copies and pastes with new ids and the next codes', () => {
    const ref = { kind: 'table' as const, id: 'id-T-01' }
    let s = run(initialState([floor([table('T-01')]), floor([], 'f2')]), { type: 'select', items: [ref] }, { type: 'duplicate' })
    let tables = currentFloor(s)!.tables
    expect(tables.map((t) => t.code)).toEqual(['T-01', 'T-02'])
    expect(tables[1].id).not.toBe('id-T-01')
    expect(tables[1]).toMatchObject({ x: 350, y: 350 })
    s = run(s, { type: 'copy' }, { type: 'selectFloor', floorId: 'f2' }, { type: 'paste' })
    tables = currentFloor(s)!.tables
    expect(tables.map((t) => t.code)).toEqual(['T-03'])
  })

  it('deleting an area keeps its tables, outside any area', () => {
    const f = { ...floor([table('A', { area_id: 'ar' })]), areas: [{ id: 'ar', name: 'Hall', color: '', x: 300, y: 300, width: 500, height: 400 }] }
    const s = run(initialState([f]), { type: 'select', items: [{ kind: 'area', id: 'ar' }] }, { type: 'delete' })
    expect(currentFloor(s)!.areas).toEqual([])
    expect(currentFloor(s)!.tables[0].area_id).toBeNull()
  })

  it('shift-select toggles, and removing a floor moves to the one before', () => {
    let s = run(initialState([floor([table('A'), table('B')]), floor([], 'f2')]),
      { type: 'select', items: [{ kind: 'table', id: 'id-A' }] },
      { type: 'select', items: [{ kind: 'table', id: 'id-B' }], additive: true },
      { type: 'select', items: [{ kind: 'table', id: 'id-A' }], additive: true })
    expect(s.selection).toEqual([{ kind: 'table', id: 'id-B' }])
    s = run(s, { type: 'selectFloor', floorId: 'f2' }, { type: 'removeFloor' })
    expect(s.floors.map((f) => f.id)).toEqual(['f1'])
    expect(s.floorId).toBe('f1')
  })

  it('saving keeps the floor and history but clears dirty', () => {
    let s = run(initialState([floor([table('A')])]), { type: 'addTable', preset: TABLE_PRESETS[0] })
    s = run(s, { type: 'saved', floors: s.floors })
    expect(s.dirty).toBe(false)
    expect(s.past.length).toBe(1)
  })
})

describe('checks before saving', () => {
  it('finds duplicate, empty and bad codes, party ranges and names', () => {
    const issues = layoutIssues([
      floor([table('A1'), table('a1', { id: 'x' }), table('', { id: 'e' }), table('has space', { id: 's' }), table('P', { id: 'p', min_party: 5 })]),
      { ...floor([], 'f2'), name: ' ' },
    ])
    expect(issues.map((i) => i.code).sort()).toEqual(['badCode', 'duplicateCode', 'duplicateCode', 'emptyCode', 'emptyName', 'partyRange'])
    expect(layoutIssues([floor([table('A'), table('B', { id: 'b' })])], 1)).toEqual([{ code: 'tooManyTables', max: 1 }])
  })
})

describe('local draft', () => {
  beforeEach(() => localStorage.clear())
  it('is offered only for the version it was made from, and only when it differs', () => {
    const saved = [floor([table('A')])]
    writeDraft('b1', 3, [floor([table('B')])])
    expect(readDraft('b1', { version: 3, floors: saved })?.floors[0].tables[0].code).toBe('B')
    expect(readDraft('b1', { version: 4, floors: saved })).toBeNull()
    expect(localStorage.getItem('samoon:floor-plan-draft:b1')).toBeNull() // the stale one is gone
    writeDraft('b1', 3, saved)
    expect(readDraft('b1', { version: 3, floors: saved })).toBeNull()
    writeDraft('b1', 3, [floor()])
    clearDraft('b1')
    expect(localStorage.getItem('samoon:floor-plan-draft:b1')).toBeNull()
  })
})

// ── The editor screen ────────────────────────────────────────────────────────

import { FloorPlanEditor, toSaveBody } from '@/components/floor-plan/FloorPlanEditor'

const plan = (floors: PlanFloor[], over: Partial<ConsoleFloorPlan> = {}): ConsoleFloorPlan => ({
  version: floors.length ? 2 : 0, updated_at: null, copied_from: null, floors, can_edit: true,
  limits: FLOOR_PLAN_LIMITS, choices: FLOOR_PLAN_CHOICES, ...over,
})

function mount(p: ConsoleFloorPlan, save = vi.fn(), locale: 'en' | 'fa' = 'en') {
  const messages = locale === 'en' ? en : fa
  render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Tehran">
      <FloorPlanEditor branchId="b1" branchName="Valiasr" plan={p} save={save} onReload={vi.fn()} />
    </NextIntlClientProvider>,
  )
  return save
}

describe('FloorPlanEditor', () => {
  beforeEach(() => {
    h.wide = true
    localStorage.clear()
  })

  it('starts an empty branch with a floor, adds a table and saves the whole layout', async () => {
    const save = vi.fn().mockImplementation(async (body) => plan(body.floors, { version: 1 }))
    mount(plan([]), save)
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.addFirstFloor }))
    expect(screen.getByRole('tab', { name: en.console.floorPlan.groundFloor })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Round table for 4' }))
    expect(screen.getAllByTestId('plan-table')).toHaveLength(1)
    // The new table is selected: its code is in the inspector.
    expect(screen.getByLabelText(en.console.floorPlan.code)).toHaveValue('T-01')
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.save }))
    expect(save).toHaveBeenCalledTimes(1)
    const body = save.mock.calls[0][0]
    expect(body.version).toBe(0)
    expect(body.floors[0]).toMatchObject({ name: 'Ground floor', tables: [{ code: 'T-01', seats: 4, shape: 'round' }] })
    expect(await screen.findByText(en.console.floorPlan.allSaved)).toBeInTheDocument()
  })

  it('starts from a ready-made layout, offering only the platform fixtures', async () => {
    const save = vi.fn().mockImplementation(async (body) => plan(body.floors, { version: 1 }))
    mount(plan([]), save)
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.templates.start }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getAllByRole('button', { name: en.console.floorPlan.templates.use })).toHaveLength(5)
    await userEvent.click(within(dialog).getByTestId('template-terrace'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('tab', { name: en.console.floorPlan.groundFloor })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByTestId('plan-table')).toHaveLength(22)
    // The palette lists only what the platform offers.
    const palette = screen.getByRole('complementary', { name: en.console.floorPlan.palette })
    expect(within(palette).getByRole('button', { name: en.console.floorPlan.fixtures.kitchen })).toBeInTheDocument()
    expect(within(palette).queryByRole('button', { name: en.console.floorPlan.fixtures.stage })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.save }))
    const body = save.mock.calls[0][0]
    expect(body.floors[0].areas.map((a: { name: string }) => a.name)).toEqual(['Hall', 'Terrace'])
    // Another floor can come from a template too.
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.templates.open }))
    await userEvent.click(within(screen.getByRole('dialog')).getByTestId('template-cafe'))
    expect(screen.getByRole('tab', { name: 'Floor 2' })).toHaveAttribute('aria-selected', 'true')
  })

  it('blocks saving with a duplicate code and points at the table', async () => {
    const save = mount(plan([floor([table('A1'), table('B1', { id: 'id-B1', x: 600 })])]))
    const code = () => screen.getByLabelText(en.console.floorPlan.code)
    fireEvent.pointerDown(screen.getAllByTestId('plan-table')[1], { button: 0 })
    await userEvent.clear(code())
    await userEvent.type(code(), 'a1{Enter}')
    const issue = await screen.findByRole('button', { name: 'The code a1 is used by more than one table.' })
    expect(screen.getByRole('button', { name: en.console.floorPlan.save })).toBeDisabled()
    expect(save).not.toHaveBeenCalled()
    await userEvent.click(issue)
    expect(screen.getAllByRole('alert').some((a) => a.textContent?.includes('a1'))).toBe(true)
  })

  it('shows a conflict instead of overwriting someone else’s save', async () => {
    const save = vi.fn().mockRejectedValue({ response: { status: 409, data: { error: { code: 'floor_plan_version_conflict' } } } })
    mount(plan([floor([table('A1')])]), save)
    fireEvent.pointerDown(screen.getByTestId('plan-table'), { button: 0 })
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(screen.queryByTestId('plan-table')).toBeNull()
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    expect(await screen.findByText(en.console.floorPlan.conflict)).toBeInTheDocument()
    expect(save.mock.calls[0][0].version).toBe(2)
    // Undo brings the table back.
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    expect(screen.getByTestId('plan-table')).toBeInTheDocument()
  })

  it('copy waits for a save, and opens once saved', async () => {
    mount(plan([floor([table('A1')])]))
    const copyButton = screen.getByRole('button', { name: en.console.floorPlan.copy.open })
    expect(copyButton).toBeEnabled()
    fireEvent.pointerDown(screen.getByTestId('plan-table'), { button: 0 })
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true })
    expect(screen.getAllByTestId('plan-table')).toHaveLength(2)
    expect(copyButton).toBeDisabled()
  })

  it('opens the copy dialog', async () => {
    mount(plan([floor([table('A1')])]))
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.copy.open }))
    expect(screen.getByTestId('copy-dialog')).toBeInTheDocument()
  })

  it('is view-only on a phone and for staff without the right', () => {
    h.wide = false
    mount(plan([floor([table('A1')])]))
    expect(screen.getByText(en.console.floorPlan.smallScreen)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.console.floorPlan.save })).toBeNull()
    expect(screen.queryByLabelText(en.console.floorPlan.palette)).toBeNull()
    fireEvent.pointerDown(screen.getByTestId('plan-table'), { button: 0 })
    expect(screen.getByLabelText(en.console.floorPlan.code)).toBeDisabled()
  })

  it('offers a kept draft, and restoring it is one undo away from the saved plan', async () => {
    writeDraft('b1', 2, [floor([table('A1'), table('Z9', { id: 'z' })])])
    mount(plan([floor([table('A1')])]))
    await userEvent.click(await screen.findByRole('button', { name: en.console.floorPlan.restoreDraft }))
    expect(screen.getAllByTestId('plan-table')).toHaveLength(2)
    expect(screen.getByText(en.console.floorPlan.unsaved)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.undo }))
    expect(screen.getAllByTestId('plan-table')).toHaveLength(1)
  })

  it('prints the saved tables, and shows a saved table’s QR code', async () => {
    mount(plan([floor([table('A1')])]))
    const print = screen.getByRole('link', { name: en.console.floorPlan.qr.printAll })
    expect(print).toHaveAttribute('href', '/console/reservations/floor-plan/print?branch=b1&floor=f1')
    fireEvent.pointerDown(screen.getByTestId('plan-table'), { button: 0 })
    expect(screen.getByRole('link', { name: 'Print 1 QR code' }))
      .toHaveAttribute('href', '/console/reservations/floor-plan/print?branch=b1&tables=id-A1')
    await userEvent.click(screen.getByRole('button', { name: en.console.floorPlan.qr.title }))
    expect(await screen.findByRole('img', { name: 'QR code of table A1' })).toBeInTheDocument()
    // Keys don't reach the plan behind the open code.
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(screen.getAllByTestId('plan-table')).toHaveLength(1)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // A table added since the save has no code yet.
    fireEvent.keyDown(window, { key: 'd', ctrlKey: true })
    expect(screen.getByText(en.console.floorPlan.qr.saveFirst)).toBeInTheDocument()
  })

  it('reads in Persian', () => {
    mount(plan([floor([table('A1')])]), vi.fn(), 'fa')
    expect(screen.getByRole('button', { name: fa.console.floorPlan.save })).toBeInTheDocument()
    expect(within(screen.getByRole('toolbar')).getByText(fa.console.floorPlan.allSaved)).toBeInTheDocument()
  })

  it('a save sends no guest-only fields', () => {
    const body = toSaveBody(5, [floor([table('A', { fits: true })])])
    expect(body.version).toBe(5)
    expect('fits' in body.floors[0].tables[0]).toBe(false)
  })
})

