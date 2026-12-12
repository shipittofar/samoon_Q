/**
 * A branch's floor plan (backend floorplans app): a top view of each floor
 * with its tables, single seats and fixed things. Sizes and positions are
 * whole centimetres; x/y is a shape's centre from the floor's top-left corner
 * and rotation turns it clockwise around that centre.
 */

export type TableKind = 'table' | 'seat'
export type TableShape = 'round' | 'square' | 'rectangle' | 'oval'
export type TableTag = 'window' | 'outdoor' | 'quiet' | 'accessible' | 'sofa' | 'private' | 'view' | 'smoking'
export type FixtureKind =
  | 'entrance' | 'door' | 'emergency_exit' | 'window' | 'wall' | 'partition' | 'column' | 'stairs'
  | 'elevator' | 'wc' | 'kitchen' | 'bar' | 'cashier' | 'stage' | 'plant' | 'other'

export interface PlanShape {
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

export interface PlanArea {
  id: string
  name: string
  /** "#rrggbb", or "" for the default. */
  color: string
  x: number
  y: number
  width: number
  height: number
}

export interface PlanTable extends PlanShape {
  id: string
  area_id: string | null
  kind: TableKind
  shape: TableShape
  /** Printed on the table and its QR code; unique in the branch, any case. */
  code: string
  name: string
  seats: number
  /** The party sizes it is offered for; max may be above seats (extra chairs). */
  min_party: number
  max_party: number
  /** Off: shown on the plan, never offered online. */
  bookable: boolean
  tags: TableTag[]
  /** Public plan with ?guests= only: suits that many guests. */
  fits?: boolean
}

export interface PlanFixture extends PlanShape {
  id: string
  kind: FixtureKind
  label: string
}

/**
 * A picture under a floor's drawing (the architect's plan, a photo from
 * above), placed in cm like everything else and faded.
 */
export interface FloorBackground {
  /** The upload (purpose floor_plan_background); guests' copies leave it out. */
  asset_id?: string
  url: string
  x: number
  y: number
  width: number
  height: number
  /** 5..100 percent. */
  opacity: number
  /** Also shown to guests and on the live floor, not only in the editor. */
  public: boolean
}

export interface PlanFloor {
  id: string
  name: string
  /** -1 basement, 0 ground floor, 1 first floor… */
  level: number
  width_cm: number
  height_cm: number
  /** Left out by older servers; null: none. */
  background?: FloorBackground | null
  areas: PlanArea[]
  tables: PlanTable[]
  fixtures: PlanFixture[]
}

export interface FloorPlanLimits {
  floors: number
  areas_per_floor: number
  tables: number
  fixtures_per_floor: number
  floor_size: [number, number]
  shape_size: [number, number]
  level: [number, number]
  seats: [number, number]
  party: [number, number]
}

export interface FloorPlanChoices {
  table_kinds: TableKind[]
  table_shapes: TableShape[]
  table_tags: TableTag[]
  fixture_kinds: FixtureKind[]
}

/** GET/PUT console layout. version 0 = the branch has never saved one. */
export interface ConsoleFloorPlan {
  version: number
  updated_at: string | null
  /** The branch it was last copied from. */
  copied_from: string | null
  floors: PlanFloor[]
  can_edit: boolean
  limits: FloorPlanLimits
  choices: FloorPlanChoices
}

/** What a save sends: the whole layout; new rows may leave their id out. */
export interface FloorPlanSave {
  /** The version the edit started from. */
  version: number
  floors: PlanFloorInput[]
}

type WithOptionalId<T extends { id: string }> = Omit<T, 'id'> & { id?: string }
export interface PlanFloorInput extends WithOptionalId<Omit<PlanFloor, 'areas' | 'tables' | 'fixtures'>> {
  areas: WithOptionalId<PlanArea>[]
  tables: WithOptionalId<Omit<PlanTable, 'fits'>>[]
  fixtures: WithOptionalId<PlanFixture>[]
}

/** One row per branch the user may see (e.g. choosing where to copy a layout). */
export interface FloorPlanBranchSummary {
  branch_id: string
  branch_name: string
  can_edit: boolean
  has_plan: boolean
  version: number
  floors: number
  tables: number
  seats: number
  updated_at: string | null
}

/** The plan as guests see it; with ?guests= tables carry `fits`. */
export interface PublicFloorPlan {
  version: number
  updated_at: string | null
  floors: PlanFloor[]
  /** With ?guests=: bookable tables for that party, best fit first. */
  suggested_table_ids?: string[]
}

/** A table's printed QR code (console): it opens the table's page for guests. */
export interface TableQrCode {
  table_id: string
  code: string
  name: string
  kind: TableKind
  seats: number
  floor_id: string
  floor_name: string
  area_name: string
  qr: { code: string; url: string }
}

/** The table a guest scanned, and its branch. */
export interface PublicFloorTable {
  id: string
  code: string
  name: string
  kind: TableKind
  seats: number
  floor_name: string
  area_name: string
  branch_id: string
  branch_slug: string
  tenant_slug: string
  table_ordering_enabled: boolean
}
