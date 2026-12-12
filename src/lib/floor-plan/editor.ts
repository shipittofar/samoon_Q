/**
 * The floor plan editor's state: the layout being edited, what is selected,
 * and undo/redo. Pure (a reducer), so every edit can be tested without a canvas.
 *
 * New rows get a client-made UUID; the server keeps ids it is given, so a
 * table keeps one id from the moment it is drawn.
 */
import type { FixtureKind, PlanArea, PlanFixture, PlanFloor, PlanTable, TableKind, TableShape } from '@/types/floor-plan'
import { clampToFloor, corners, MIN_SIZE, nextCode, normalizeAngle } from './geometry'

export type ItemKind = 'table' | 'fixture' | 'area'
export interface ItemRef {
  kind: ItemKind
  id: string
}

export interface EditorState {
  floors: PlanFloor[]
  floorId: string | null
  selection: ItemRef[]
  /** Copied items (any floor), pasted onto the current one. */
  clipboard: { tables: PlanTable[]; fixtures: PlanFixture[]; areas: PlanArea[] } | null
  past: PlanFloor[][]
  future: PlanFloor[][]
  /** Differs from the last saved/loaded layout. */
  dirty: boolean
}

export interface TablePreset {
  kind: TableKind
  shape: TableShape
  seats: number
  width: number
  height: number
}

export const TABLE_PRESETS: TablePreset[] = [
  { kind: 'table', shape: 'round', seats: 2, width: 70, height: 70 },
  { kind: 'table', shape: 'square', seats: 2, width: 70, height: 70 },
  { kind: 'table', shape: 'round', seats: 4, width: 100, height: 100 },
  { kind: 'table', shape: 'square', seats: 4, width: 90, height: 90 },
  { kind: 'table', shape: 'rectangle', seats: 6, width: 180, height: 90 },
  { kind: 'table', shape: 'rectangle', seats: 8, width: 240, height: 90 },
  { kind: 'table', shape: 'oval', seats: 10, width: 300, height: 120 },
  { kind: 'seat', shape: 'round', seats: 1, width: 45, height: 45 },
]

/** Sensible first size of each fixed thing (cm). */
export const FIXTURE_SIZES: Record<FixtureKind, [number, number]> = {
  entrance: [160, 20], door: [90, 20], emergency_exit: [100, 20], window: [150, 15], wall: [400, 15],
  partition: [200, 10], column: [40, 40], stairs: [120, 300], elevator: [160, 160], wc: [200, 200],
  kitchen: [400, 300], bar: [300, 70], cashier: [120, 70], stage: [400, 250], plant: [50, 50], other: [100, 100],
}

const HISTORY = 100
const newId = () => globalThis.crypto.randomUUID()

export function initialState(floors: PlanFloor[] = []): EditorState {
  return { floors, floorId: floors[0]?.id ?? null, selection: [], clipboard: null, past: [], future: [], dirty: false }
}

/** Fields of a table, fixture or area (their `kind`s differ, so it is not a plain intersection). */
export type ItemPatch = Partial<Omit<PlanTable, 'kind'> & Omit<PlanFixture, 'kind'> & PlanArea> & { kind?: TableKind | FixtureKind }

export type EditorAction =
  | { type: 'load'; floors: PlanFloor[]; keepFloor?: boolean }
  | { type: 'saved'; floors: PlanFloor[] }
  /** Swap in another layout as one undoable edit (e.g. a restored draft). */
  | { type: 'replace'; floors: PlanFloor[] }
  | { type: 'selectFloor'; floorId: string }
  | { type: 'addFloor'; name: string; width_cm?: number; height_cm?: number }
  /** A ready-made floor (lib/floor-plan/templates), added after the others and opened. */
  | { type: 'addTemplate'; floor: PlanFloor }
  | { type: 'updateFloor'; patch: Partial<Pick<PlanFloor, 'name' | 'level' | 'width_cm' | 'height_cm' | 'background'>> }
  | { type: 'moveFloor'; by: -1 | 1 }
  | { type: 'removeFloor' }
  | { type: 'addTable'; preset: TablePreset; at?: { x: number; y: number }; prefix?: string }
  | { type: 'addFixture'; fixture: FixtureKind; at?: { x: number; y: number } }
  | { type: 'addArea'; name: string; at?: { x: number; y: number } }
  | { type: 'select'; items: ItemRef[]; additive?: boolean }
  /** Take a history step before a run of unrecorded changes (a drag). */
  | { type: 'checkpoint' }
  | { type: 'update'; ref: ItemRef; patch: ItemPatch; record?: boolean }
  /** Set positions of several items at once (a drag), without a history step. */
  | { type: 'place'; positions: Array<ItemRef & { x: number; y: number }> }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'rotate'; by: number }
  | { type: 'duplicate' }
  | { type: 'copy' }
  | { type: 'paste' }
  | { type: 'delete' }
  | { type: 'undo' }
  | { type: 'redo' }

type Collection = 'tables' | 'fixtures' | 'areas'
const COLLECTION: Record<ItemKind, Collection> = { table: 'tables', fixture: 'fixtures', area: 'areas' }

export function currentFloor(state: EditorState): PlanFloor | undefined {
  return state.floors.find((f) => f.id === state.floorId)
}

export function findItem(floor: PlanFloor | undefined, ref: ItemRef): PlanTable | PlanFixture | PlanArea | undefined {
  return (floor?.[COLLECTION[ref.kind]] as Array<{ id: string }> | undefined)?.find((i) => i.id === ref.id) as
    PlanTable | PlanFixture | PlanArea | undefined
}

export const isSelected = (state: EditorState, ref: ItemRef) =>
  state.selection.some((s) => s.kind === ref.kind && s.id === ref.id)

/** A change to the layout, with a history step. */
function edit(state: EditorState, floors: PlanFloor[], extra: Partial<EditorState> = {}): EditorState {
  return { ...state, ...extra, floors, past: [...state.past, state.floors].slice(-HISTORY), future: [], dirty: true }
}

function mapFloor(state: EditorState, fn: (f: PlanFloor) => PlanFloor): PlanFloor[] {
  return state.floors.map((f) => (f.id === state.floorId ? fn(f) : f))
}

function center(floor: PlanFloor) {
  return { x: Math.round(floor.width_cm / 2), y: Math.round(floor.height_cm / 2) }
}

/** Room kept around a table for its chairs when looking for a free spot. */
const CHAIR_ROOM = 45
const SPOT_STEP = 25

interface Box { x0: number; y0: number; x1: number; y1: number }

function boxOf(s: { x: number; y: number; width: number; height: number; rotation: number }, pad: number): Box {
  const pts = corners(s)
  return {
    x0: Math.min(...pts.map((p) => p.x)) - pad, x1: Math.max(...pts.map((p) => p.x)) + pad,
    y0: Math.min(...pts.map((p) => p.y)) - pad, y1: Math.max(...pts.map((p) => p.y)) + pad,
  }
}

/**
 * Where a new thing of this size goes: the free spot nearest the floor's
 * centre (so additions don't pile up on one another), or the centre when the
 * floor is full.
 */
export function freeSpot(floor: PlanFloor, width: number, height: number, pad = 0): { x: number; y: number } {
  const c = center(floor)
  const taken = [
    ...floor.tables.map((t) => boxOf(t, t.kind === 'table' ? CHAIR_ROOM : 0)),
    ...floor.fixtures.map((f) => boxOf(f, 0)),
  ]
  const hw = width / 2 + pad
  const hh = height / 2 + pad
  const fits = (x: number, y: number) =>
    x - hw >= 0 && y - hh >= 0 && x + hw <= floor.width_cm && y + hh <= floor.height_cm &&
    !taken.some((b) => x - hw < b.x1 && x + hw > b.x0 && y - hh < b.y1 && y + hh > b.y0)
  const rings = Math.ceil(Math.max(floor.width_cm, floor.height_cm) / 2 / SPOT_STEP)
  for (let r = 0; r <= rings; r++) {
    // Walk the ring's cells, nearest to the centre first.
    const cells: [number, number][] = []
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) === r) cells.push([i, j])
      }
    }
    cells.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2))
    for (const [i, j] of cells) {
      const x = c.x + i * SPOT_STEP
      const y = c.y + j * SPOT_STEP
      if (fits(x, y)) return { x, y }
    }
  }
  return c
}

/** Offset of a pasted/duplicated copy, kept on the floor. */
const OFFSET = 50

function cloneOnto(
  floor: PlanFloor,
  floors: PlanFloor[],
  items: { tables: PlanTable[]; fixtures: PlanFixture[]; areas: PlanArea[] },
): { floor: PlanFloor; selection: ItemRef[] } {
  const all = [...floors.filter((f) => f.id !== floor.id), floor]
  const areaIds = new Map(items.areas.map((a) => [a.id, newId()]))
  const areas = items.areas.map((a) => clampToFloor({ ...a, id: areaIds.get(a.id)!, x: a.x + OFFSET, y: a.y + OFFSET }, floor))
  const tables: PlanTable[] = []
  for (const t of items.tables) {
    const prefix = /^(.*)-\d+$/.exec(t.code)?.[1] || (t.kind === 'seat' ? 'S' : 'T')
    const code = nextCode([...all, { ...floor, tables: [...floor.tables, ...tables] }], prefix)
    const areaId = t.area_id && (areaIds.get(t.area_id) ?? (floor.areas.some((a) => a.id === t.area_id) ? t.area_id : null))
    tables.push(clampToFloor({ ...t, id: newId(), code, area_id: areaId || null, x: t.x + OFFSET, y: t.y + OFFSET }, floor))
  }
  const fixtures = items.fixtures.map((x) => clampToFloor({ ...x, id: newId(), x: x.x + OFFSET, y: x.y + OFFSET }, floor))
  return {
    floor: { ...floor, areas: [...floor.areas, ...areas], tables: [...floor.tables, ...tables], fixtures: [...floor.fixtures, ...fixtures] },
    selection: [
      ...tables.map((t) => ({ kind: 'table' as const, id: t.id })),
      ...fixtures.map((x) => ({ kind: 'fixture' as const, id: x.id })),
      ...areas.map((a) => ({ kind: 'area' as const, id: a.id })),
    ],
  }
}

function selected(state: EditorState) {
  const floor = currentFloor(state)
  const pick = <K extends ItemKind>(kind: K) =>
    state.selection.filter((s) => s.kind === kind).map((s) => findItem(floor, s)).filter(Boolean)
  return {
    tables: pick('table') as PlanTable[],
    fixtures: pick('fixture') as PlanFixture[],
    areas: pick('area') as PlanArea[],
  }
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const floor = currentFloor(state)
  switch (action.type) {
    case 'load':
    case 'saved': {
      const keep = action.type === 'saved' || action.keepFloor
      const floorId = keep && action.floors.some((f) => f.id === state.floorId) ? state.floorId : action.floors[0]?.id ?? null
      if (action.type === 'load') return { ...initialState(action.floors), floorId }
      return { ...state, floors: action.floors, floorId, dirty: false, selection: state.selection }
    }
    case 'replace': {
      const floorId = action.floors.some((f) => f.id === state.floorId) ? state.floorId : action.floors[0]?.id ?? null
      return edit(state, action.floors, { floorId, selection: [] })
    }
    case 'selectFloor':
      return state.floors.some((f) => f.id === action.floorId) ? { ...state, floorId: action.floorId, selection: [] } : state
    case 'addFloor': {
      const level = state.floors.length ? Math.max(...state.floors.map((f) => f.level)) + 1 : 0
      const added: PlanFloor = {
        id: newId(), name: action.name, level, width_cm: action.width_cm ?? 1500, height_cm: action.height_cm ?? 1000,
        areas: [], tables: [], fixtures: [],
      }
      return edit(state, [...state.floors, added], { floorId: added.id, selection: [] })
    }
    case 'addTemplate':
      return edit(state, [...state.floors, action.floor], { floorId: action.floor.id, selection: [] })
    case 'updateFloor': {
      if (!floor) return state
      return edit(state, mapFloor(state, (f) => {
        const next = { ...f, ...action.patch }
        // A smaller floor pulls everything back onto it.
        const keep = <T extends { x: number; y: number }>(rows: T[]) => rows.map((r) => clampToFloor(r, next))
        return { ...next, areas: keep(next.areas), tables: keep(next.tables), fixtures: keep(next.fixtures) }
      }))
    }
    case 'moveFloor': {
      const i = state.floors.findIndex((f) => f.id === state.floorId)
      const j = i + action.by
      if (i < 0 || j < 0 || j >= state.floors.length) return state
      const floors = [...state.floors]
      ;[floors[i], floors[j]] = [floors[j], floors[i]]
      return edit(state, floors)
    }
    case 'removeFloor': {
      if (!floor) return state
      const i = state.floors.indexOf(floor)
      const floors = state.floors.filter((f) => f !== floor)
      return edit(state, floors, { floorId: floors[Math.max(0, i - 1)]?.id ?? null, selection: [] })
    }
    case 'addTable': {
      if (!floor) return state
      const p = action.preset
      const at = action.at ?? freeSpot(floor, p.width, p.height, p.kind === 'table' ? CHAIR_ROOM : 0)
      const table: PlanTable = clampToFloor({
        id: newId(), area_id: null, kind: p.kind, shape: p.shape,
        code: nextCode(state.floors, action.prefix ?? (p.kind === 'seat' ? 'S' : 'T')),
        name: '', seats: p.seats, min_party: 1, max_party: p.seats, bookable: true, tags: [],
        x: at.x, y: at.y, width: p.width, height: p.height, rotation: 0,
      }, floor)
      return edit(state, mapFloor(state, (f) => ({ ...f, tables: [...f.tables, table] })), {
        selection: [{ kind: 'table', id: table.id }],
      })
    }
    case 'addFixture': {
      if (!floor) return state
      const [width, height] = FIXTURE_SIZES[action.fixture]
      const at = action.at ?? freeSpot(floor, width, height)
      const fixture: PlanFixture = clampToFloor(
        { id: newId(), kind: action.fixture, label: '', x: at.x, y: at.y, width, height, rotation: 0 }, floor,
      )
      return edit(state, mapFloor(state, (f) => ({ ...f, fixtures: [...f.fixtures, fixture] })), {
        selection: [{ kind: 'fixture', id: fixture.id }],
      })
    }
    case 'addArea': {
      if (!floor) return state
      const at = action.at ?? center(floor)
      const area: PlanArea = clampToFloor({
        id: newId(), name: action.name, color: '',
        x: at.x, y: at.y, width: Math.min(600, floor.width_cm), height: Math.min(400, floor.height_cm),
      }, floor)
      return edit(state, mapFloor(state, (f) => ({ ...f, areas: [...f.areas, area] })), {
        selection: [{ kind: 'area', id: area.id }],
      })
    }
    case 'select': {
      if (!action.additive) return { ...state, selection: action.items }
      const next = [...state.selection]
      for (const item of action.items) {
        const at = next.findIndex((s) => s.kind === item.kind && s.id === item.id)
        if (at >= 0) next.splice(at, 1)
        else next.push(item)
      }
      return { ...state, selection: next }
    }
    case 'checkpoint':
      return { ...state, past: [...state.past, state.floors].slice(-HISTORY), future: [] }
    case 'update': {
      if (!floor || !findItem(floor, action.ref)) return state
      const key = COLLECTION[action.ref.kind]
      const floors = mapFloor(state, (f) => ({
        ...f,
        [key]: (f[key] as Array<{ id: string }>).map((row) => {
          if (row.id !== action.ref.id) return row
          const next = { ...row, ...action.patch } as PlanTable & PlanArea
          if ('rotation' in action.patch) next.rotation = normalizeAngle(next.rotation)
          if ('width' in action.patch) next.width = Math.max(MIN_SIZE, Math.round(next.width))
          if ('height' in action.patch) next.height = Math.max(MIN_SIZE, Math.round(next.height))
          return clampToFloor(next, f)
        }),
      }))
      return action.record === false ? { ...state, floors, dirty: true } : edit(state, floors)
    }
    case 'place': {
      if (!floor) return state
      const at = new Map(action.positions.map((p) => [`${p.kind}:${p.id}`, p]))
      const move = <T extends { id: string; x: number; y: number }>(kind: ItemKind, rows: T[]) =>
        rows.map((r) => {
          const p = at.get(`${kind}:${r.id}`)
          return p ? clampToFloor({ ...r, x: p.x, y: p.y }, floor) : r
        })
      const floors = mapFloor(state, (f) => ({
        ...f, tables: move('table', f.tables), fixtures: move('fixture', f.fixtures), areas: move('area', f.areas),
      }))
      return { ...state, floors, dirty: true }
    }
    case 'nudge':
    case 'rotate': {
      if (!floor || !state.selection.length) return state
      const touch = <T extends { id: string; x: number; y: number; rotation?: number }>(kind: ItemKind, rows: T[]) =>
        rows.map((r) => {
          if (!isSelected(state, { kind, id: r.id })) return r
          if (action.type === 'nudge') return clampToFloor({ ...r, x: r.x + action.dx, y: r.y + action.dy }, floor)
          return r.rotation === undefined ? r : { ...r, rotation: normalizeAngle(r.rotation + action.by) }
        })
      return edit(state, mapFloor(state, (f) => ({
        ...f, tables: touch('table', f.tables), fixtures: touch('fixture', f.fixtures), areas: touch('area', f.areas),
      })))
    }
    case 'copy': {
      const items = selected(state)
      return items.tables.length + items.fixtures.length + items.areas.length ? { ...state, clipboard: items } : state
    }
    case 'duplicate':
    case 'paste': {
      const items = action.type === 'paste' ? state.clipboard : selected(state)
      if (!floor || !items || !(items.tables.length + items.fixtures.length + items.areas.length)) return state
      const out = cloneOnto(floor, state.floors, items)
      return edit(state, mapFloor(state, () => out.floor), { selection: out.selection })
    }
    case 'delete': {
      if (!floor || !state.selection.length) return state
      const gone = (kind: ItemKind) => (r: { id: string }) => !isSelected(state, { kind, id: r.id })
      const goneAreas = new Set(state.selection.filter((s) => s.kind === 'area').map((s) => s.id))
      return edit(state, mapFloor(state, (f) => ({
        ...f,
        areas: f.areas.filter(gone('area')),
        fixtures: f.fixtures.filter(gone('fixture')),
        // Tables of a removed area stay, outside any area.
        tables: f.tables.filter(gone('table')).map((t) => (t.area_id && goneAreas.has(t.area_id) ? { ...t, area_id: null } : t)),
      })), { selection: [] })
    }
    case 'undo': {
      const prev = state.past[state.past.length - 1]
      if (!prev) return state
      return {
        ...state, floors: prev, past: state.past.slice(0, -1), future: [state.floors, ...state.future], dirty: true,
        floorId: prev.some((f) => f.id === state.floorId) ? state.floorId : prev[0]?.id ?? null,
        selection: state.selection.filter((s) => findItem(prev.find((f) => f.id === state.floorId), s)),
      }
    }
    case 'redo': {
      const next = state.future[0]
      if (!next) return state
      return {
        ...state, floors: next, past: [...state.past, state.floors], future: state.future.slice(1), dirty: true,
        floorId: next.some((f) => f.id === state.floorId) ? state.floorId : next[0]?.id ?? null,
        selection: state.selection.filter((s) => findItem(next.find((f) => f.id === state.floorId), s)),
      }
    }
  }
}

// ── Checks before saving (the server checks the same) ────────────────────────

export type LayoutIssue =
  | { code: 'duplicateCode'; floorId: string; ref: ItemRef; value: string }
  | { code: 'emptyCode'; floorId: string; ref: ItemRef }
  | { code: 'badCode'; floorId: string; ref: ItemRef; value: string }
  | { code: 'partyRange'; floorId: string; ref: ItemRef }
  | { code: 'emptyName'; floorId: string; ref?: ItemRef }
  | { code: 'tooManyTables'; max: number }

export function layoutIssues(floors: PlanFloor[], maxTables = 500): LayoutIssue[] {
  const issues: LayoutIssue[] = []
  const seen = new Map<string, number>()
  for (const f of floors) for (const t of f.tables) seen.set(t.code.trim().toLowerCase(), (seen.get(t.code.trim().toLowerCase()) ?? 0) + 1)
  let count = 0
  for (const f of floors) {
    if (!f.name.trim()) issues.push({ code: 'emptyName', floorId: f.id })
    for (const a of f.areas) if (!a.name.trim()) issues.push({ code: 'emptyName', floorId: f.id, ref: { kind: 'area', id: a.id } })
    for (const t of f.tables) {
      count++
      const ref: ItemRef = { kind: 'table', id: t.id }
      if (!t.code.trim()) issues.push({ code: 'emptyCode', floorId: f.id, ref })
      else if (!/^(?!~)\S{1,16}$/u.test(t.code)) issues.push({ code: 'badCode', floorId: f.id, ref, value: t.code })
      else if ((seen.get(t.code.trim().toLowerCase()) ?? 0) > 1) issues.push({ code: 'duplicateCode', floorId: f.id, ref, value: t.code })
      if (t.min_party > t.max_party) issues.push({ code: 'partyRange', floorId: f.id, ref })
    }
  }
  if (count > maxTables) issues.push({ code: 'tooManyTables', max: maxTables })
  return issues
}

/** Counts shown in the editor. */
export function floorStats(floor: PlanFloor | undefined) {
  const tables = floor?.tables ?? []
  return {
    tables: tables.filter((t) => t.kind === 'table').length,
    seats: tables.reduce((n, t) => n + t.seats, 0),
    bookableSeats: tables.filter((t) => t.bookable).reduce((n, t) => n + t.seats, 0),
  }
}
