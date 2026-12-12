/**
 * Mock mode's live floor (NEXT_PUBLIC_USE_MOCK): a few reservations kept in
 * memory per branch, at the tables of its mock floor plan, worked out the way
 * the server does (floorplans/services/live.py). Staff actions on them (status,
 * tables, walk-ins) change them here, so the view can be tried end to end.
 */
import type { PlanTable } from '@/types/floor-plan'
import type { Reservation, ReservationSource, ReservationStatus } from '@/types'
import type { TableOption } from '@/services/reservation-tables.service'
import type { FloorTimeline, LiveFloor, LiveReservation, LiveTable, WalkIn } from '@/services/floor-live.service'

const MINUTE = 60_000
const LOOKAHEAD = 60 * MINUTE
const LATE_AFTER = 15 * MINUTE
const WAITING: ReservationStatus[] = ['pending', 'confirmed']
const ACTIVE: ReservationStatus[] = ['pending', 'confirmed', 'seated']

interface Row {
  id: string
  branchId: string
  name: string
  phone: string
  guests: number
  status: ReservationStatus
  source: ReservationSource
  notes: string
  start: number
  end: number
  tableIds: string[]
}

const branches = new Map<string, { tables: PlanTable[]; rows: Row[] }>()
let serial = 0
const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
const day = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms))

function seed(branchId: string, tables: PlanTable[], now: number): Row[] {
  const row = (name: string, guests: number, status: ReservationStatus, from: number, tableIds: string[]): Row => ({
    id: `mock-live-${++serial}`, branchId, name, phone: '+989120000000', guests, status, source: 'online',
    notes: '', start: now + from * MINUTE, end: now + (from + 120) * MINUTE, tableIds,
  })
  const [a, b, c, d] = tables
  return [
    ...(a ? [row('Sara Ahmadi', Math.min(3, a.seats), 'seated', -40, [a.id])] : []),
    ...(b ? [row('Reza Karimi', 2, 'confirmed', -20, [b.id])] : []),
    ...(c ? [row('Mina Rad', Math.min(4, c.max_party), 'confirmed', 30, [c.id])] : []),
    ...(d ? [row('Ali Navabi', 2, 'confirmed', 150, [d.id])] : []),
    ...(tables.length ? [row('Neda Sohrabi', 2, 'pending', 15, [])] : []),
  ]
}

function store(branchId: string, tables: PlanTable[]) {
  let entry = branches.get(branchId)
  if (!entry) {
    entry = { tables, rows: seed(branchId, tables, Date.now()) }
    branches.set(branchId, entry)
  }
  entry.tables = tables
  // Tables removed from the plan let go of their guests.
  const ids = new Set(tables.map((t) => t.id))
  for (const r of entry.rows) r.tableIds = r.tableIds.filter((id) => ids.has(id))
  return entry
}

function find(id: string): { row: Row; tables: PlanTable[] } | null {
  for (const entry of branches.values()) {
    const row = entry.rows.find((r) => r.id === id)
    if (row) return { row, tables: entry.tables }
  }
  return null
}

function summary(r: Row, tables: PlanTable[], now: number): LiveReservation {
  const held = tables.filter((t) => r.tableIds.includes(t.id)).sort((x, y) => x.code.localeCompare(y.code))
  return {
    id: r.id, guest_name: r.name, guest_phone: r.phone, party_size: r.guests, status: r.status, source: r.source,
    notes: r.notes, date: day(r.start), time: hhmm(r.start), ends: hhmm(r.end),
    starts_at: new Date(r.start).toISOString(), ends_at: new Date(r.end).toISOString(),
    late: WAITING.includes(r.status) && now >= r.start + LATE_AFTER,
    table_ids: held.map((t) => t.id), table_codes: held.map((t) => t.code),
  }
}

function asReservation(r: Row, tables: PlanTable[]): Reservation {
  return {
    id: r.id, branch_id: r.branchId, date: day(r.start), time: hhmm(r.start), end_time: hhmm(r.end),
    reserved_at: new Date(r.start).toISOString(), guests: r.guests, name: r.name, phone_number: r.phone,
    status: r.status, source: r.source, notes: r.notes || undefined, created_at: new Date(r.start).toISOString(),
    tables: tables.filter((t) => r.tableIds.includes(t.id))
      .map((t) => ({ id: t.id, code: t.code, name: t.name, seats: t.seats, floor_name: '', area_name: '' })),
  }
}

const overlaps = (r: Row, start: number, end: number) => r.start < end && r.end > start
const mockError = (code: string) =>
  Object.assign(new Error(code), { response: { status: 400, data: { error: { status_code: 400, code, message: code } } } })

export const mockFloorLive = {
  async live(branchId: string, tables: PlanTable[]): Promise<LiveFloor> {
    await delay()
    const now = Date.now()
    const { rows } = store(branchId, tables)
    const active = rows.filter((r) => ACTIVE.includes(r.status) && (r.end > now || r.status === 'seated'))
      .sort((x, y) => x.start - y.start)
    const out: LiveTable[] = tables.map((table) => {
      const here = active.filter((r) => r.tableIds.includes(table.id))
      const seated = here.find((r) => r.status === 'seated')
      const due = here.find((r) => WAITING.includes(r.status) && r.start <= now)
      const upcoming = here.filter((r) => WAITING.includes(r.status) && r.start > now)
      const [state, current] = seated ? ['seated', seated] as const
        : due ? ['due', due] as const
        : upcoming[0] && upcoming[0].start - now <= LOOKAHEAD ? ['reserved', upcoming[0]] as const
        : ['free', null] as const
      const following = upcoming.find((r) => r !== current)
      return {
        id: table.id, state,
        reservation: current ? summary(current, tables, now) : null,
        next: following ? summary(following, tables, now) : null,
        orders: { open: 0, ready: 0 },
      }
    })
    const unplaced = active
      .filter((r) => !r.tableIds.length && (r.status === 'seated' || r.start < now + LOOKAHEAD))
      .map((r) => summary(r, tables, now))
    return { now: new Date(now).toISOString(), time: hhmm(now), tables: out, unplaced }
  },

  /** The day's reservations by table, the way floorplans/services/timeline.py lays them out. */
  async timeline(branchId: string, tables: PlanTable[], date?: string): Promise<FloorTimeline> {
    await delay()
    const now = Date.now()
    const today = date ?? day(now)
    const { rows } = store(branchId, tables)
    const shown = rows.filter((r) => r.status !== 'cancelled' && day(r.start) === today).sort((x, y) => x.start - y.start)
    const [y, m, d] = today.split('-').map(Number)
    const HOUR = 60 * MINUTE
    let start = new Date(y, m - 1, d, 12).getTime()
    let end = new Date(y, m - 1, d, 22).getTime()
    for (const r of shown) { start = Math.min(start, r.start); end = Math.max(end, r.end) }
    // Whole hours on the local clock (zones such as Tehran are not whole hours from UTC).
    start = new Date(start).setMinutes(0, 0, 0)
    const last = new Date(end)
    end = last.getMinutes() || last.getSeconds() || last.getMilliseconds() ? last.setMinutes(60, 0, 0) : end
    return {
      date: today, closed: false, zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      start: new Date(start).toISOString(), end: new Date(end).toISOString(), now: new Date(now).toISOString(),
      tables: tables.map((t) => ({
        id: t.id, bookings: shown.filter((r) => r.tableIds.includes(t.id)).map((r) => summary(r, tables, now)),
      })),
      unplaced: shown.filter((r) => !r.tableIds.length).map((r) => summary(r, tables, now)),
    }
  },

  async walkIn(branchId: string, body: WalkIn): Promise<Reservation> {
    await delay()
    const entry = branches.get(branchId)
    if (!entry) throw mockError('table_not_found')
    const now = Date.now()
    let end = now + 120 * MINUTE
    for (const r of entry.rows) {
      if (!ACTIVE.includes(r.status) || !r.tableIds.some((id) => body.tableIds.includes(id))) continue
      if (r.status === 'seated' || overlaps(r, now, now + 1)) throw mockError('reservation_table_unavailable')
      if (r.start > now) end = Math.min(end, r.start)
    }
    if (end - now < 30 * MINUTE) throw mockError('reservation_table_unavailable')
    const row: Row = {
      id: `mock-live-${++serial}`, branchId, name: body.name?.trim() ?? '', phone: body.phone?.trim() ?? '',
      guests: body.guests, status: 'seated', source: 'walk_in', notes: body.notes?.trim() ?? '',
      start: now, end, tableIds: [...body.tableIds],
    }
    entry.rows.push(row)
    return asReservation(row, entry.tables)
  },

  /** A mock live reservation moved on, or null when it is not one of these. */
  setStatus(id: string, status: ReservationStatus): Reservation | null {
    const hit = find(id)
    if (!hit) return null
    hit.row.status = status
    return asReservation(hit.row, hit.tables)
  },

  tableOptions(id: string): TableOption[] | null {
    const hit = find(id)
    if (!hit) return null
    const { row, tables } = hit
    const others = [...branches.values()].flatMap((e) => e.rows)
      .filter((r) => r !== row && ACTIVE.includes(r.status) && overlaps(r, row.start, row.end))
    const held = new Set(others.flatMap((r) => r.tableIds))
    return tables.map((t) => ({
      id: t.id, code: t.code, name: t.name, kind: t.kind, seats: t.seats, min_party: t.min_party,
      max_party: t.max_party, bookable: t.bookable, floor_id: '', floor_name: '', area_name: '',
      suits: t.min_party <= row.guests && row.guests <= t.max_party,
      free: !held.has(t.id), selected: row.tableIds.includes(t.id),
    }))
  },

  setTables(id: string, tableIds: string[]): Reservation | null {
    const hit = find(id)
    if (!hit) return null
    hit.row.tableIds = [...tableIds]
    return asReservation(hit.row, hit.tables)
  },

  /** Test hook. */
  reset() {
    branches.clear()
  },
}
