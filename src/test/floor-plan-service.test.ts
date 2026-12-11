/**
 * Floor plans phase 1: the console layout API (save, version check, copy to
 * other branches) and fitting a party to tables.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { FloorPlanSave, PlanFloor, PlanTable } from '@/types/floor-plan'

const h = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }))
vi.mock('@/services/axios.instance', () => ({ default: { get: h.get, put: h.put, post: h.post } }))

const table = (code: string, over: Partial<PlanTable> = {}): PlanTable => ({
  id: code, area_id: null, kind: 'table', shape: 'square', code, name: '', seats: 4, min_party: 1, max_party: 4,
  bookable: true, tags: [], x: 100, y: 100, width: 80, height: 80, rotation: 0, ...over,
})
const floor = (tables: PlanTable[], id = 'f1'): PlanFloor => ({
  id, name: 'Ground', level: 0, width_cm: 1500, height_cm: 1000, areas: [], tables, fixtures: [],
})

describe('server API', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'false')
    h.get.mockReset().mockResolvedValue({ data: {} })
    h.put.mockReset().mockResolvedValue({ data: {} })
    h.post.mockReset().mockResolvedValue({ data: { copied: [] } })
  })

  it('reads, saves and copies at the console URLs', async () => {
    const { consoleFloorPlanService, floorPlanService } = await import('@/services/floor-plan.service')
    await consoleFloorPlanService.layout('t1', 'b1')
    expect(h.get).toHaveBeenLastCalledWith('/floor-plans/console/tenants/t1/branches/b1/')
    const body: FloorPlanSave = { version: 3, floors: [] }
    await consoleFloorPlanService.save('t1', 'b1', body)
    expect(h.put).toHaveBeenCalledWith('/floor-plans/console/tenants/t1/branches/b1/', body)
    await consoleFloorPlanService.copy('t1', 'b1', ['b2', 'b3'], true)
    expect(h.post).toHaveBeenCalledWith('/floor-plans/console/tenants/t1/branches/b1/copy/', { branch_ids: ['b2', 'b3'], replace: true })
    await consoleFloorPlanService.branches('t1')
    expect(h.get).toHaveBeenLastCalledWith('/floor-plans/console/tenants/t1/')
    await floorPlanService.publicPlan('b1', 4)
    expect(h.get).toHaveBeenLastCalledWith('/floor-plans/branches/b1/', { params: { guests: 4 } })
    await floorPlanService.publicPlan('b1')
    expect(h.get).toHaveBeenLastCalledWith('/floor-plans/branches/b1/', { params: {} })
  })

  it('reads the error codes of a refused save or copy', async () => {
    const { floorPlanErrorCode, floorPlanTakenBranches } = await import('@/services/floor-plan.service')
    const taken = { response: { status: 409, data: { error: { code: 'floor_plan_exists', diagnostics: { branch_ids: ['b2'] } } } } }
    expect(floorPlanErrorCode(taken)).toBe('floor_plan_exists')
    expect(floorPlanTakenBranches(taken)).toEqual(['b2'])
    expect(floorPlanErrorCode({ response: { data: { error: { code: 'floor_plan_version_conflict' } } } })).toBe('floor_plan_version_conflict')
    expect(floorPlanErrorCode(new Error('network'))).toBeUndefined()
    expect(floorPlanTakenBranches(undefined)).toEqual([])
  })
})

describe('tables for a party', () => {
  it('ranks like the server: enough seats, fewest empty ones, then plan order', async () => {
    const { rankTablesForParty } = await import('@/services/floor-plan.service')
    const floors = [floor([
      table('T2', { seats: 2, max_party: 2 }), table('T4'), table('T6', { seats: 6, max_party: 6, min_party: 3 }),
      table('T4x', { max_party: 5 }), table('VIP', { seats: 8, max_party: 8, bookable: false }),
      table('B1', { kind: 'seat', seats: 1, max_party: 1 }),
    ])]
    const codes = (n: number) => rankTablesForParty(floors, n).map((t) => t.code)
    expect(codes(4)).toEqual(['T4', 'T4x', 'T6'])
    expect(codes(5)).toEqual(['T6', 'T4x'])
    expect(codes(1)).toEqual(['B1', 'T2', 'T4', 'T4x'])
    expect(codes(9)).toEqual([])
  })
})

describe('mock mode', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('NEXT_PUBLIC_USE_MOCK', 'true')
  })

  it('keeps versions, refuses stale saves and copies all or none', async () => {
    const { consoleFloorPlanService: svc, floorPlanErrorCode, floorPlanTakenBranches, resetMockFloorPlans, floorPlanService } =
      await import('@/services/floor-plan.service')
    resetMockFloorPlans()
    const t = 'tenant-samoon-01'
    expect((await svc.layout(t, 'main')).version).toBe(0)
    const { id: _id, ...newTable } = table('A-1')
    void _id
    const saved = await svc.save(t, 'main', { version: 0, floors: [{ ...floor([]), tables: [newTable] }] })
    expect(saved.version).toBe(1)
    expect(saved.floors[0].tables[0].id).toBeTruthy()
    await expect(svc.save(t, 'main', { version: 0, floors: [] })).rejects.toSatisfy(
      (e: unknown) => floorPlanErrorCode(e) === 'floor_plan_version_conflict',
    )

    await expect(svc.copy(t, 'nowhere', ['main'])).rejects.toSatisfy((e: unknown) => floorPlanErrorCode(e) === 'floor_plan_empty')
    const others = (await svc.branches(t)).map((b) => b.branch_id).filter((id) => id !== 'main')
    expect(others.length).toBeGreaterThan(0)
    await svc.copy(t, 'main', [others[0]])
    const copy = await svc.layout(t, others[0])
    expect(copy.copied_from).toBe('main')
    expect(copy.floors[0].tables[0].code).toBe('A-1')
    expect(copy.floors[0].tables[0].id).not.toBe(saved.floors[0].tables[0].id)

    let refused: unknown
    await svc.copy(t, 'main', others).catch((e) => { refused = e })
    expect(floorPlanTakenBranches(refused)).toEqual([others[0]])
    await svc.copy(t, 'main', others, true)
    expect((await svc.branches(t)).filter((b) => b.has_plan).length).toBe(others.length + 1)

    const pub = await floorPlanService.publicPlan('main', 3)
    expect(pub.suggested_table_ids).toEqual([saved.floors[0].tables[0].id])
    expect(pub.floors[0].tables[0].fits).toBe(true)
  })
})
