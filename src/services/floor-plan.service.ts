/** Floor plans: the console's layout of each branch, and the plan guests see. */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { branchManagementService } from './branch.service'
import { uploadService } from './upload.service'
import { MOCK_TABLES } from '@/lib/mock-reservation-tables'
import type {
  ConsoleFloorPlan,
  FloorBackground,
  FloorPlanBranchSummary,
  FloorPlanChoices,
  FloorPlanLimits,
  FloorPlanSave,
  PlanFloor,
  PlanTable,
  PublicFloorPlan,
  PublicFloorTable,
  TableQrCode,
} from '@/types/floor-plan'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const delay = (ms = 300) => new Promise<void>((r) => setTimeout(r, ms))

/** Error codes the server answers floor plan calls with. */
const ERROR_CODES = ['floor_plan_version_conflict', 'floor_plan_exists', 'floor_plan_empty', 'table_not_found'] as const
export type FloorPlanErrorCode = (typeof ERROR_CODES)[number]

interface ApiErrorShape {
  response?: { status?: number; data?: { error?: { code?: string; diagnostics?: { branch_ids?: string[] } } } }
}

export function floorPlanErrorCode(err: unknown): FloorPlanErrorCode | undefined {
  const code = (err as ApiErrorShape)?.response?.data?.error?.code
  return (ERROR_CODES as readonly string[]).includes(code ?? '') ? (code as FloorPlanErrorCode) : undefined
}

/** The branches that already had a layout, when a copy was refused for them. */
export function floorPlanTakenBranches(err: unknown): string[] {
  return (err as ApiErrorShape)?.response?.data?.error?.diagnostics?.branch_ids ?? []
}

// ── Mock (NEXT_PUBLIC_USE_MOCK): layouts kept in memory per branch ───────────

export const FLOOR_PLAN_LIMITS: FloorPlanLimits = {
  floors: 20,
  areas_per_floor: 50,
  tables: 500,
  fixtures_per_floor: 500,
  floor_size: [100, 50_000],
  shape_size: [10, 50_000],
  level: [-10, 200],
  seats: [1, 50],
  party: [1, 100],
}

export const FLOOR_PLAN_CHOICES: FloorPlanChoices = {
  table_kinds: ['table', 'seat'],
  table_shapes: ['round', 'square', 'rectangle', 'oval'],
  table_tags: ['window', 'outdoor', 'quiet', 'accessible', 'sofa', 'private', 'view', 'smoking'],
  fixture_kinds: [
    'entrance', 'door', 'emergency_exit', 'window', 'wall', 'partition', 'column', 'stairs',
    'elevator', 'wc', 'kitchen', 'bar', 'cashier', 'stage', 'plant', 'other',
  ],
}

interface MockPlan {
  version: number
  updated_at: string | null
  copied_from: string | null
  floors: PlanFloor[]
}

/**
 * The mock restaurant branches start with a small plan holding the fixed mock
 * tables (same ids), so booking, changing and seating by table, and choosing
 * a table on the map, can be tried offline. Other branches start empty.
 */
function starterPlan(): MockPlan {
  const spots: Record<string, Pick<PlanTable, 'shape' | 'x' | 'y' | 'width' | 'height'>> = {
    'T-01': { shape: 'square', x: 160, y: 160, width: 70, height: 70 },
    'T-02': { shape: 'square', x: 420, y: 300, width: 90, height: 90 },
    'T-03': { shape: 'rectangle', x: 960, y: 380, width: 180, height: 90 },
    VIP: { shape: 'rectangle', x: 360, y: 610, width: 240, height: 90 },
  }
  const areas = [
    { id: 'mock-area-hall', name: 'Hall', color: '', x: 360, y: 400, width: 680, height: 760 },
    { id: 'mock-area-terrace', name: 'Terrace', color: '#16a34a', x: 960, y: 400, width: 440, height: 760 },
  ]
  const tables: PlanTable[] = MOCK_TABLES.map((t) => ({
    id: t.id, area_id: t.area_name === 'Terrace' ? 'mock-area-terrace' : t.area_name === 'Hall' ? 'mock-area-hall' : null,
    kind: t.kind, code: t.code, name: t.name, seats: t.seats, min_party: t.min_party, max_party: t.max_party,
    bookable: t.bookable, tags: [...t.tags] as PlanTable['tags'], rotation: 0, ...spots[t.code],
  }))
  return {
    version: 1, updated_at: null, copied_from: null,
    floors: [{
      id: 'mock-floor-1', name: 'Ground floor', level: 0, width_cm: 1200, height_cm: 800, areas, tables,
      fixtures: [
        { id: 'mock-fx-window', kind: 'window', label: '', x: 300, y: 8, width: 400, height: 15, rotation: 0 },
        { id: 'mock-fx-door', kind: 'door', label: '', x: 700, y: 650, width: 90, height: 20, rotation: 90 },
        { id: 'mock-fx-entrance', kind: 'entrance', label: '', x: 600, y: 790, width: 160, height: 20, rotation: 0 },
        { id: 'mock-fx-plant', kind: 'plant', label: '', x: 1120, y: 120, width: 50, height: 50, rotation: 0 },
      ],
    }],
  }
}

class MockPlans extends Map<string, MockPlan> {
  /** Off after a reset: tests start from no plans at all. */
  starters = true
  get(branchId: string): MockPlan | undefined {
    if (this.starters && !super.has(branchId) && branchId.startsWith('branch-rest')) super.set(branchId, starterPlan())
    return super.get(branchId)
  }
}
const mockPlans = new MockPlans()
const emptyPlan = (): MockPlan => ({ version: 0, updated_at: null, copied_from: null, floors: [] })
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `id-${Math.random().toString(36).slice(2)}`)

function mockError(status: number, code: FloorPlanErrorCode, branchIds?: string[]) {
  return Object.assign(new Error(code), {
    response: { status, data: { error: { code, ...(branchIds ? { diagnostics: { branch_ids: branchIds } } : {}) } } },
  })
}

/** Fill missing ids, the way the server does. */
function withIds(floors: FloorPlanSave['floors']): PlanFloor[] {
  return floors.map((f) => ({
    ...f,
    id: f.id ?? newId(),
    areas: f.areas.map((a) => ({ ...a, id: a.id ?? newId() })),
    tables: f.tables.map((t) => ({ ...t, id: t.id ?? newId() })),
    fixtures: f.fixtures.map((x) => ({ ...x, id: x.id ?? newId() })),
  }))
}

function freshIds(floors: PlanFloor[]): PlanFloor[] {
  return floors.map((f) => {
    const areaIds = new Map(f.areas.map((a) => [a.id, newId()]))
    return {
      ...f,
      id: newId(),
      // A floor's picture stays with its branch, as on the server.
      background: null,
      areas: f.areas.map((a) => ({ ...a, id: areaIds.get(a.id)! })),
      tables: f.tables.map((t) => ({ ...t, id: newId(), area_id: t.area_id ? areaIds.get(t.area_id) ?? null : null })),
      fixtures: f.fixtures.map((x) => ({ ...x, id: newId() })),
    }
  })
}

const consoleOut = (plan: MockPlan): ConsoleFloorPlan => ({
  ...structuredClone(plan),
  can_edit: true,
  limits: FLOOR_PLAN_LIMITS,
  choices: FLOOR_PLAN_CHOICES,
})

/** Same order as the server: enough seats first, then fewest empty ones, then plan order. */
export function rankTablesForParty(floors: PlanFloor[], guests: number): PlanTable[] {
  const order = floors.flatMap((f) => f.tables)
  return order
    .filter((t) => t.bookable && t.min_party <= guests && guests <= t.max_party)
    .map((t) => ({ t, floor: floors.findIndex((f) => f.tables.includes(t)), i: order.indexOf(t) }))
    .sort((a, b) =>
      Number(a.t.seats < guests) - Number(b.t.seats < guests)
      || Math.abs(a.t.seats - guests) - Math.abs(b.t.seats - guests)
      || a.floor - b.floor
      || a.i - b.i)
    .map(({ t }) => t)
}

/**
 * Mock mode: the tables a party may book on the branch's mock floor plan,
 * best first, as guests are offered them; null when it has none, so the
 * fixed mock tables apply instead.
 */
export function mockPlanTablesFor(branchId: string | undefined, guests: number) {
  const floors = (branchId && mockPlans.get(branchId)?.floors) || []
  if (!floors.some((f) => f.tables.some((t) => t.bookable))) return null
  return rankTablesForParty(floors, guests).map((t) => {
    const floor = floors.find((f) => f.tables.includes(t))!
    return {
      id: t.id, code: t.code, name: t.name, kind: t.kind, seats: t.seats, tags: [...t.tags],
      floor_name: floor.name, area_name: floor.areas.find((a) => a.id === t.area_id)?.name ?? '',
    }
  })
}

/** Mock mode: the table a booking gets on the branch's mock plan (the chosen one, else the best); null without a plan. */
export function mockPlanTableFor(branchId: string | undefined, guests: number, tableId?: string | null) {
  const offered = mockPlanTablesFor(branchId, guests)
  if (!offered) return null
  const table = tableId ? offered.find((t) => t.id === tableId) : offered[0]
  if (!table) return []
  const { id, code, name, seats, floor_name, area_name } = table
  return [{ id, code, name, seats, floor_name, area_name }]
}

// Printed codes per table id (mock): kept across edits, like the server.
const mockQr = new Map<string, string>()
const mockQrCode = () => Math.random().toString(36).slice(2, 10)

function mockQrRows(branchId: string): TableQrCode[] {
  const plan = mockPlans.get(branchId)
  if (!plan) return []
  return plan.floors.flatMap((f) => f.tables.map((t) => {
    if (!mockQr.has(t.id)) mockQr.set(t.id, mockQrCode())
    const code = mockQr.get(t.id)!
    return {
      table_id: t.id, code: t.code, name: t.name, kind: t.kind, seats: t.seats, floor_id: f.id, floor_name: f.name,
      area_name: f.areas.find((a) => a.id === t.area_id)?.name ?? '',
      qr: { code, url: `https://api.example.com/qr/${code}` },
    }
  }))
}

/** Test hook: forget the mock layouts. */
/** Tests: forget every mock plan, the restaurants' starter plans included. */
export function resetMockFloorPlans() {
  mockPlans.clear()
  mockPlans.starters = false
  mockQr.clear()
}

// ── API ──────────────────────────────────────────────────────────────────────

/** A floor's picture as guests get it: only when shown to them, without the upload's id. */
function guestBackground(bg: FloorBackground | null | undefined): FloorBackground | null {
  if (!bg?.public) return null
  const guest = { ...bg }
  delete guest.asset_id
  return guest
}

/**
 * Upload a picture for a floor of a branch's plan; it is kept once the layout
 * is saved with it. Mock mode keeps the file in the browser.
 */
export async function uploadFloorBackground(file: File, tenantId: string, branchId: string): Promise<{ asset_id: string; url: string }> {
  if (USE_MOCK) {
    await delay()
    return { asset_id: newId(), url: URL.createObjectURL(file) }
  }
  const asset = await uploadService.uploadFile({ file, purpose: 'floor_plan_background', tenantId, branchId })
  return { asset_id: String(asset.assetId), url: asset.url }
}

export const floorPlanService = {
  /** The plan as guests see it; with `guests`, which tables suit the party. */
  async publicPlan(branchId: string, guests?: number): Promise<PublicFloorPlan> {
    if (USE_MOCK) {
      await delay()
      const plan = structuredClone(mockPlans.get(branchId) ?? emptyPlan())
      plan.floors = plan.floors.map((f) => ({ ...f, background: guestBackground(f.background) }))
      if (guests === undefined) return { version: plan.version, updated_at: plan.updated_at, floors: plan.floors }
      const suggested = rankTablesForParty(plan.floors, guests).map((t) => t.id)
      for (const t of plan.floors.flatMap((f) => f.tables)) t.fits = suggested.includes(t.id)
      return { version: plan.version, updated_at: plan.updated_at, floors: plan.floors, suggested_table_ids: suggested }
    }
    const { data } = await api.get<PublicFloorPlan>(ENDPOINTS.FLOOR_PLANS.PUBLIC(branchId), {
      params: guests === undefined ? {} : { guests },
    })
    return data
  },

  /** The table a guest scanned (rejects with table_not_found once it is off the plan). */
  async table(tableId: string): Promise<PublicFloorTable> {
    if (USE_MOCK) {
      await delay()
      for (const [branchId, plan] of mockPlans) {
        for (const f of plan.floors) {
          const t = f.tables.find((x) => x.id === tableId)
          if (t) {
            return {
              id: t.id, code: t.code, name: t.name, kind: t.kind, seats: t.seats, floor_name: f.name,
              area_name: f.areas.find((a) => a.id === t.area_id)?.name ?? '',
              branch_id: branchId, branch_slug: '', tenant_slug: '', table_ordering_enabled: true,
            }
          }
        }
      }
      throw mockError(400, 'table_not_found')
    }
    const { data } = await api.get<PublicFloorTable>(ENDPOINTS.FLOOR_PLANS.PUBLIC_TABLE(tableId))
    return data
  },
}

export const consoleFloorPlanService = {
  async branches(tenantId: string): Promise<FloorPlanBranchSummary[]> {
    if (USE_MOCK) {
      // The same branches the console lists.
      return (await branchManagementService.getTenantsBranches(tenantId)).map((b) => {
        const plan = mockPlans.get(b.id) ?? emptyPlan()
        const tables = plan.floors.flatMap((f) => f.tables)
        return {
          branch_id: b.id, branch_name: b.name, can_edit: true, has_plan: plan.floors.length > 0,
          version: plan.version, floors: plan.floors.length, tables: tables.length,
          seats: tables.reduce((n, t) => n + t.seats, 0), updated_at: plan.updated_at,
        }
      })
    }
    const { data } = await api.get<FloorPlanBranchSummary[]>(ENDPOINTS.FLOOR_PLANS.CONSOLE_BRANCHES(tenantId))
    return data
  },

  async layout(tenantId: string, branchId: string): Promise<ConsoleFloorPlan> {
    if (USE_MOCK) {
      await delay()
      return consoleOut(mockPlans.get(branchId) ?? emptyPlan())
    }
    const { data } = await api.get<ConsoleFloorPlan>(ENDPOINTS.FLOOR_PLANS.CONSOLE_LAYOUT(tenantId, branchId))
    return data
  },

  /** Save the whole layout; rejects with floor_plan_version_conflict when someone saved meanwhile. */
  async save(tenantId: string, branchId: string, body: FloorPlanSave): Promise<ConsoleFloorPlan> {
    if (USE_MOCK) {
      await delay()
      const current = mockPlans.get(branchId) ?? emptyPlan()
      if (body.version !== current.version) throw mockError(409, 'floor_plan_version_conflict')
      const next: MockPlan = {
        ...current, version: current.version + 1, updated_at: new Date().toISOString(), floors: withIds(body.floors),
      }
      mockPlans.set(branchId, next)
      return consoleOut(next)
    }
    const { data } = await api.put<ConsoleFloorPlan>(ENDPOINTS.FLOOR_PLANS.CONSOLE_LAYOUT(tenantId, branchId), body)
    return data
  },

  /** Every saved table with its printed QR code (one is made for a table that has none). */
  async qrCodes(tenantId: string, branchId: string): Promise<TableQrCode[]> {
    if (USE_MOCK) {
      await delay()
      return mockQrRows(branchId)
    }
    const { data } = await api.get<TableQrCode[]>(ENDPOINTS.FLOOR_PLANS.CONSOLE_QR_CODES(tenantId, branchId))
    return data
  },

  /** A new code for one table; the old printed one stops working. */
  async regenerateQr(tenantId: string, branchId: string, tableId: string): Promise<TableQrCode> {
    if (USE_MOCK) {
      await delay()
      const row = mockQrRows(branchId).find((r) => r.table_id === tableId)
      if (!row) throw mockError(400, 'table_not_found')
      mockQr.set(tableId, mockQrCode())
      return mockQrRows(branchId).find((r) => r.table_id === tableId)!
    }
    const { data } = await api.post<TableQrCode>(ENDPOINTS.FLOOR_PLANS.CONSOLE_QR_REGENERATE(tenantId, branchId, tableId))
    return data
  },

  /** Copy the branch's layout to others, all or none; `replace` to overwrite ones that have a layout. */
  async copy(tenantId: string, branchId: string, targetIds: string[], replace = false): Promise<{ copied: FloorPlanBranchSummary[] }> {
    if (USE_MOCK) {
      await delay()
      const source = mockPlans.get(branchId)
      if (!source?.floors.length) throw mockError(400, 'floor_plan_empty')
      const targets = [...new Set(targetIds)].filter((id) => id !== branchId)
      const taken = targets.filter((id) => (mockPlans.get(id)?.floors.length ?? 0) > 0)
      if (taken.length && !replace) throw mockError(409, 'floor_plan_exists', taken)
      for (const id of targets) {
        const current = mockPlans.get(id) ?? emptyPlan()
        mockPlans.set(id, {
          version: current.version + 1, updated_at: new Date().toISOString(), copied_from: branchId,
          floors: freshIds(source.floors),
        })
      }
      const all = await consoleFloorPlanService.branches(tenantId)
      return { copied: all.filter((b) => targets.includes(b.branch_id)) }
    }
    const { data } = await api.post<{ copied: FloorPlanBranchSummary[] }>(
      ENDPOINTS.FLOOR_PLANS.CONSOLE_COPY(tenantId, branchId),
      { branch_ids: targetIds, replace },
    )
    return data
  },
}
