/**
 * Ready-made layouts an owner can start from: a small café, a restaurant
 * hall, a restaurant with a terrace, fine dining with a private room, and a
 * banquet hall. Each builds whole floors with new ids; table codes continue
 * from the tables already on the plan, so a template can be added as another
 * floor. Sizes are centimetres, spaced so chairs never touch.
 */
import type { FixtureKind, PlanArea, PlanFixture, PlanFloor, PlanTable, TableShape, TableTag } from '@/types/floor-plan'
import { nextCode } from './geometry'

export const TEMPLATE_IDS = ['cafe', 'restaurant', 'terrace', 'fineDining', 'banquet'] as const
export type TemplateId = (typeof TEMPLATE_IDS)[number]

/** Names a template gives its floor and areas, in the owner's language. */
export interface TemplateNames {
  floor: string
  hall: string
  terrace: string
  vip: string
}

type TableSpec = [shape: TableShape, seats: number, x: number, y: number, tags?: TableTag[]]
const SIZES: Record<string, [number, number]> = {
  'round:2': [70, 70], 'square:2': [70, 70], 'round:4': [100, 100], 'square:4': [90, 90],
  'rectangle:6': [180, 90], 'rectangle:8': [240, 90], 'oval:10': [300, 120], 'round:1': [45, 45],
}

interface Draft {
  width: number
  height: number
  areas?: Array<{ key: keyof Omit<TemplateNames, 'floor'>; color: string; x0: number; y0: number; x1: number; y1: number; prefix: string; tables: TableSpec[] }>
  tables?: TableSpec[]
  seats?: Array<[x: number, y: number]>
  fixtures: Array<[kind: FixtureKind, x: number, y: number, width: number, height: number, rotation?: number]>
}

const DRAFTS: Record<TemplateId, Draft> = {
  cafe: {
    width: 900, height: 650,
    tables: [
      ['round', 2, 110, 110, ['window']], ['round', 2, 280, 110, ['window']], ['round', 2, 450, 110, ['window']],
      ['square', 4, 120, 280], ['square', 4, 300, 280], ['round', 2, 470, 280],
    ],
    seats: [[640, 170], [700, 170], [760, 170], [820, 170]],
    fixtures: [
      ['window', 280, 8, 380, 15], ['bar', 740, 100, 300, 70], ['cashier', 800, 560, 120, 70],
      ['wc', 100, 560, 180, 150], ['entrance', 450, 640, 160, 20],
    ],
  },
  restaurant: {
    width: 1500, height: 1000,
    areas: [{
      key: 'hall', color: '', x0: 20, y0: 20, x1: 1180, y1: 860, prefix: 'T',
      tables: [
        ...[150, 330, 510, 690, 870, 1050].map((x): TableSpec => ['round', 2, x, 110, ['window']]),
        ...[330, 530].flatMap((y) => [200, 420, 640, 860, 1080].map((x): TableSpec => ['square', 4, x, y])),
        ...[250, 550, 850].map((x): TableSpec => ['rectangle', 6, x, 740]),
      ],
    }],
    fixtures: [
      ['window', 200, 8, 200, 15], ['window', 600, 8, 200, 15], ['window', 1000, 8, 200, 15],
      ['kitchen', 1340, 160, 300, 300], ['bar', 1330, 420, 300, 70], ['cashier', 1330, 560, 120, 70],
      ['wc', 1380, 880, 200, 200], ['entrance', 600, 990, 160, 20],
    ],
  },
  terrace: {
    width: 1500, height: 1300,
    areas: [
      {
        key: 'hall', color: '', x0: 20, y0: 20, x1: 1180, y1: 760, prefix: 'T',
        tables: [160, 360, 560].flatMap((y) => [200, 420, 640, 860].map((x): TableSpec => ['square', 4, x, y])),
      },
      {
        key: 'terrace', color: '#16a34a', x0: 20, y0: 810, x1: 1480, y1: 1280, prefix: 'O',
        tables: [930, 1150].flatMap((y) => [200, 420, 640, 860, 1080].map((x): TableSpec => ['round', 4, x, y, ['outdoor']])),
      },
    ],
    fixtures: [
      ['kitchen', 1330, 170, 300, 300], ['bar', 1330, 420, 300, 70], ['wc', 1350, 640, 200, 200],
      ['window', 500, 785, 600, 15], ['door', 1000, 785, 90, 20], ['plant', 1350, 930, 50, 50],
      ['plant', 1350, 1150, 50, 50], ['entrance', 10, 400, 160, 20, 90],
    ],
  },
  fineDining: {
    width: 1400, height: 900,
    areas: [
      {
        key: 'hall', color: '', x0: 20, y0: 20, x1: 900, y1: 700, prefix: 'T',
        tables: [
          ...[150, 330, 510, 690].map((x): TableSpec => ['round', 2, x, 110, ['window']]),
          ...[330, 560].flatMap((y) => [170, 410, 650].map((x): TableSpec => ['round', 4, x, y])),
        ],
      },
      {
        key: 'vip', color: '#a855f7', x0: 940, y0: 20, x1: 1380, y1: 880, prefix: 'V',
        tables: [['oval', 10, 1160, 300, ['private']], ['rectangle', 8, 1160, 620, ['private']]],
      },
    ],
    fixtures: [
      ['window', 420, 8, 600, 15], ['partition', 920, 200, 300, 10, 90], ['door', 920, 450, 90, 20, 90],
      ['partition', 920, 700, 300, 10, 90], ['kitchen', 170, 815, 300, 150], ['wc', 450, 815, 180, 150],
      ['entrance', 720, 890, 160, 20],
    ],
  },
  banquet: {
    width: 1500, height: 1000,
    tables: [430, 620, 810].flatMap((y) => [250, 600, 950, 1300].map((x): TableSpec => ['rectangle', 8, x, y])),
    fixtures: [
      ['stage', 750, 140, 400, 250], ['bar', 1300, 140, 300, 70], ['wc', 150, 140, 200, 200],
      ['entrance', 750, 990, 160, 20],
    ],
  },
}

const newId = () => globalThis.crypto.randomUUID()

/** Its floor, with codes that follow the ones already on ``existing``. */
export function buildTemplate(id: TemplateId, names: TemplateNames, existing: PlanFloor[] = []): PlanFloor {
  const draft = DRAFTS[id]
  const floor: PlanFloor = {
    id: newId(), name: names.floor, level: existing.length ? Math.max(...existing.map((f) => f.level)) + 1 : 0,
    width_cm: draft.width, height_cm: draft.height, areas: [], tables: [], fixtures: [],
  }
  const addTable = ([shape, seats, x, y, tags = []]: TableSpec, prefix: string, areaId: string | null) => {
    const [width, height] = SIZES[`${shape}:${seats}`]
    const table: PlanTable = {
      id: newId(), area_id: areaId, kind: seats === 1 ? 'seat' : 'table', shape,
      code: nextCode([...existing, floor], prefix), name: '', seats,
      // Big tables are kept for parties of half their seats or more.
      min_party: seats >= 6 ? Math.ceil(seats / 2) : 1, max_party: seats, bookable: true, tags: [...tags],
      x, y, width, height, rotation: 0,
    }
    floor.tables.push(table)
  }
  for (const area of draft.areas ?? []) {
    const row: PlanArea = {
      id: newId(), name: names[area.key], color: area.color,
      x: (area.x0 + area.x1) / 2, y: (area.y0 + area.y1) / 2, width: area.x1 - area.x0, height: area.y1 - area.y0,
    }
    floor.areas.push(row)
    for (const spec of area.tables) addTable(spec, area.prefix, row.id)
  }
  for (const spec of draft.tables ?? []) addTable(spec, 'T', null)
  for (const [x, y] of draft.seats ?? []) addTable(['round', 1, x, y], 'S', null)
  floor.fixtures = draft.fixtures.map(([kind, x, y, width, height, rotation = 0]): PlanFixture => ({
    id: newId(), kind, label: '', x, y, width, height, rotation,
  }))
  return floor
}

/** Tables and seats a template brings. */
export function templateCounts(id: TemplateId): { tables: number; seats: number } {
  const draft = DRAFTS[id]
  const specs = [...(draft.areas ?? []).flatMap((a) => a.tables), ...(draft.tables ?? [])]
  const singles = draft.seats?.length ?? 0
  return { tables: specs.length + singles, seats: specs.reduce((sum, [, seats]) => sum + seats, 0) + singles }
}
