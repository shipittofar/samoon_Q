/** Floor plans: the console's layout of each branch, and the plan guests see. */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { branchManagementService } from './branch.service'
import type {
  ConsoleFloorPlan,
  FloorPlanBranchSummary,
  FloorPlanChoices,
  FloorPlanLimits,
  FloorPlanSave,
  PlanFloor,
  PlanTable,
  PublicFloorPlan,
} from '@/types/floor-plan'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const delay = (ms = 300) => new Promise<void>((r) => setTimeout(r, ms))

/** Error codes the server answers a save or copy with. */
export type FloorPlanErrorCode = 'floor_plan_version_conflict' | 'floor_plan_exists' | 'floor_plan_empty'

interface ApiErrorShape {
  response?: { status?: number; data?: { error?: { code?: string; diagnostics?: { branch_ids?: string[] } } } }
}

export function floorPlanErrorCode(err: unknown): FloorPlanErrorCode | undefined {
  const code = (err as ApiErrorShape)?.response?.data?.error?.code
  return code === 'floor_plan_version_conflict' || code === 'floor_plan_exists' || code === 'floor_plan_empty'
    ? code
    : undefined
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

const mockPlans = new Map<string, MockPlan>()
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

/** Test hook: forget the mock layouts. */
export function resetMockFloorPlans() {
  mockPlans.clear()
}

// ── API ──────────────────────────────────────────────────────────────────────

export const floorPlanService = {
  /** The plan as guests see it; with `guests`, which tables suit the party. */
  async publicPlan(branchId: string, guests?: number): Promise<PublicFloorPlan> {
    if (USE_MOCK) {
      await delay()
      const plan = structuredClone(mockPlans.get(branchId) ?? emptyPlan())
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
