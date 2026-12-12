/** Phase 6: ready-made layouts are valid plans with room for every chair. */
import { describe, it, expect } from 'vitest'
import { buildTemplate, templateCounts, TEMPLATE_IDS } from '@/lib/floor-plan/templates'
import { editorReducer, initialState, layoutIssues } from '@/lib/floor-plan/editor'
import type { PlanFloor } from '@/types/floor-plan'

const NAMES = { floor: 'Ground floor', hall: 'Hall', terrace: 'Terrace', vip: 'VIP' }
/** Room a chair takes outside a table's edge. */
const CHAIR = 45

type Box = { x0: number; y0: number; x1: number; y1: number }
const box = (s: { x: number; y: number; width: number; height: number; rotation?: number }, pad = 0): Box => {
  const turned = (s.rotation ?? 0) % 180 === 90
  const [w, h] = turned ? [s.height, s.width] : [s.width, s.height]
  return { x0: s.x - w / 2 - pad, y0: s.y - h / 2 - pad, x1: s.x + w / 2 + pad, y1: s.y + h / 2 + pad }
}
const meets = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

function clashes(floor: PlanFloor): string[] {
  const out: string[] = []
  const tables = floor.tables
  tables.forEach((a, i) => {
    const room = a.kind === 'seat' ? 0 : CHAIR
    const ab = box(a, room)
    if (ab.x0 < 0 || ab.y0 < 0 || ab.x1 > floor.width_cm || ab.y1 > floor.height_cm) out.push(`${a.code} leaves the floor`)
    tables.slice(i + 1).forEach((b) => {
      if (meets(ab, box(b, b.kind === 'seat' ? 0 : CHAIR))) out.push(`${a.code} touches ${b.code}`)
    })
    floor.fixtures.forEach((f) => {
      if (meets(ab, box(f))) out.push(`${a.code} touches ${f.kind}`)
    })
  })
  floor.fixtures.forEach((f) => {
    const fb = box(f)
    if (fb.x0 < 0 || fb.y0 < 0 || fb.x1 > floor.width_cm || fb.y1 > floor.height_cm) out.push(`${f.kind} leaves the floor`)
  })
  return out
}

describe('layout templates', () => {
  it.each(TEMPLATE_IDS)('%s is a valid plan where every chair fits', (id) => {
    const floor = buildTemplate(id, NAMES)
    expect(clashes(floor)).toEqual([])
    expect(layoutIssues([floor])).toEqual([])
    const counts = templateCounts(id)
    expect(floor.tables).toHaveLength(counts.tables)
    expect(floor.tables.reduce((sum, t) => sum + t.seats, 0)).toBe(counts.seats)
    // Tables in an area say so, and lie inside it.
    for (const t of floor.tables.filter((tb) => tb.area_id)) {
      const area = floor.areas.find((a) => a.id === t.area_id)!
      const a = box(area), b = box(t)
      expect(b.x0 >= a.x0 && b.x1 <= a.x1 && b.y0 >= a.y0 && b.y1 <= a.y1, `${t.code} in ${area.name}`).toBe(true)
    }
  })

  it('names, tags and party sizes', () => {
    const terrace = buildTemplate('terrace', NAMES)
    expect(terrace.areas.map((a) => a.name)).toEqual(['Hall', 'Terrace'])
    const outside = terrace.tables.filter((t) => t.code.startsWith('O-'))
    expect(outside).toHaveLength(10)
    expect(outside.every((t) => t.tags.includes('outdoor'))).toBe(true)
    const vip = buildTemplate('fineDining', NAMES).tables.filter((t) => t.code.startsWith('V-'))
    expect(vip.map((t) => [t.code, t.seats, t.min_party, t.tags])).toEqual([
      ['V-01', 10, 5, ['private']], ['V-02', 8, 4, ['private']],
    ])
    expect(buildTemplate('cafe', NAMES).tables.filter((t) => t.kind === 'seat').map((t) => t.code))
      .toEqual(['S-01', 'S-02', 'S-03', 'S-04'])
  })

  it('added as another floor, its codes follow the plan and it opens', () => {
    const first = buildTemplate('restaurant', NAMES)
    let state = editorReducer(initialState([first]), { type: 'addTemplate', floor: buildTemplate('cafe', { ...NAMES, floor: 'First floor' }, [first]) })
    expect(state.floors).toHaveLength(2)
    expect(state.floorId).toBe(state.floors[1].id)
    expect(state.floors[1].level).toBe(1)
    expect(state.floors[1].tables[0].code).toBe('T-20')
    expect(layoutIssues(state.floors)).toEqual([])
    expect(state.dirty).toBe(true)
    state = editorReducer(state, { type: 'undo' })
    expect(state.floors).toHaveLength(1)
  })
})
