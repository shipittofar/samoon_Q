/**
 * Mock mode's waitlist (NEXT_PUBLIC_USE_MOCK): entries kept in memory per
 * branch, worked out the way the server does (reservations/services/waitlist.py)
 * closely enough to try the screens. Tables that fit come from the mock live
 * floor; seating goes through its walk-ins.
 */
import { consoleFloorPlanService } from '@/services/floor-plan.service'
import { mockFloorLive } from '@/lib/mock-floor-live'
import type {
  BranchWaitlist, ConsoleWaitlistEntry, JoinWaitlist, MyWaitlistEntry, WaitlistEntry, WaitlistTable, WaitlistWalkIn,
} from '@/services/waitlist.service'

const MINUTE = 60_000
const WALK_IN_SHORTEST = 30 * MINUTE
const ACTIVE = new Set(['waiting', 'called'])

interface Row extends WaitlistEntry {
  mine: boolean
  branchName: string
}

const rows: Row[] = []
const seeded = new Set<string>()
let serial = 0
const pad = (n: number) => String(n).padStart(2, '0')
const day = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const hhmm = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms))
const mockError = (code: string) =>
  Object.assign(new Error(code), { response: { status: 400, data: { error: { status_code: 400, code, message: code } } } })

function row(branchId: string, over: Partial<Row>): Row {
  const now = Date.now()
  return {
    id: `mock-wait-${++serial}`, branch_id: branchId, source: 'walk_in', status: 'waiting', date: day(now),
    wanted_at: null, wanted_time: null, party_size: 2, guest_name: '', guest_phone: '', notes: '',
    created_at: new Date(now).toISOString(), called_at: null, called_table_code: '', reservation_id: null,
    mine: false, branchName: '', ...over,
  }
}

function seed(branchId: string) {
  if (seeded.has(branchId)) return
  seeded.add(branchId)
  const now = Date.now()
  const later = Math.ceil((now + 120 * MINUTE) / (30 * MINUTE)) * 30 * MINUTE
  rows.push(
    row(branchId, { guest_name: 'Neda Sohrabi', guest_phone: '+989121111111', created_at: new Date(now - 12 * MINUTE).toISOString() }),
    row(branchId, {
      source: 'online', guest_name: 'Kian Moradi', guest_phone: '+989122222222', party_size: 4,
      wanted_at: new Date(later).toISOString(), wanted_time: hhmm(later), date: day(later),
      created_at: new Date(now - 40 * MINUTE).toISOString(),
    }),
  )
}

const find = (id: string) => {
  const hit = rows.find((r) => r.id === id)
  if (!hit) throw Object.assign(mockError('waitlist_entry_not_found'), { response: { status: 404, data: { error: { status_code: 404, code: 'waitlist_entry_not_found', message: '' } } } })
  if (!ACTIVE.has(hit.status)) throw mockError('waitlist_entry_closed')
  return hit
}
const plain = ({ mine: _mine, branchName: _name, ...entry }: Row): WaitlistEntry => entry
const position = (entry: Row) =>
  rows.filter((r) => r.branch_id === entry.branch_id && r.date === entry.date && ACTIVE.has(r.status)
    && r.source === entry.source && r.wanted_at === entry.wanted_at && r.created_at < entry.created_at).length + 1
const asMine = (r: Row): MyWaitlistEntry => ({ ...plain(r), branch_name: r.branchName, position: position(r) })

export const mockWaitlist = {
  async mine(): Promise<MyWaitlistEntry[]> {
    await delay()
    return rows.filter((r) => r.mine && ACTIVE.has(r.status)).map(asMine)
  },

  async join(body: JoinWaitlist): Promise<MyWaitlistEntry> {
    await delay()
    if (rows.some((r) => r.mine && r.branch_id === body.branchId && r.date === body.date && ACTIVE.has(r.status))) {
      throw mockError('waitlist_already_joined')
    }
    const [y, m, d] = body.date.split('-').map(Number)
    const [hh, mm] = body.time.split(':').map(Number)
    const wanted = new Date(y, m - 1, d, hh, mm)
    const entry = row(body.branchId, {
      source: 'online', date: body.date, wanted_at: wanted.toISOString(), wanted_time: body.time,
      party_size: body.guests, guest_name: body.name, guest_phone: body.phone, notes: body.notes ?? '',
      mine: true, branchName: 'Downtown',
    })
    rows.push(entry)
    return asMine(entry)
  },

  async leave(id: string): Promise<WaitlistEntry> {
    await delay()
    const entry = find(id)
    entry.status = 'left'
    return plain(entry)
  },

  async branch(tenantId: string, branchId: string): Promise<BranchWaitlist> {
    seed(branchId)
    const plan = await consoleFloorPlanService.layout(tenantId, branchId)
    const tables = plan.floors.flatMap((f) => f.tables)
    const live = await mockFloorLive.live(branchId, tables)
    const now = Date.now()
    const state = new Map(live.tables.map((t) => [t.id, t]))
    const today = day(now)
    const entries: ConsoleWaitlistEntry[] = rows
      .filter((r) => r.branch_id === branchId && r.date === today && ACTIVE.has(r.status))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((r) => {
        const suits = tables.filter((t) => t.min_party <= r.party_size && r.party_size <= t.max_party)
        const later = r.wanted_at && Date.parse(r.wanted_at) > now
        const fits = suits.filter((t) => {
          if (later) return true
          const s = state.get(t.id)
          if (!s || s.state === 'seated' || s.state === 'due') return false
          const coming = s.state === 'reserved' ? s.reservation : s.next
          return !coming || Date.parse(coming.starts_at) - now >= WALK_IN_SHORTEST
        })
        const best: WaitlistTable[] = [...fits]
          .sort((a, b) => Number(a.seats < r.party_size) - Number(b.seats < r.party_size) || Math.abs(a.seats - r.party_size) - Math.abs(b.seats - r.party_size))
          .slice(0, 5)
          .map((t) => ({ id: t.id, code: t.code, seats: t.seats, bookable: t.bookable }))
        return { ...plain(r), fits: best }
      })
    const done: BranchWaitlist['done'] = {}
    for (const r of rows) {
      if (r.branch_id === branchId && r.date === today && !ACTIVE.has(r.status)) done[r.status] = (done[r.status] ?? 0) + 1
    }
    return { date: today, now: new Date(now).toISOString(), entries, done }
  },

  async addWalkIn(branchId: string, body: WaitlistWalkIn): Promise<WaitlistEntry> {
    await delay()
    seed(branchId)
    const entry = row(branchId, {
      party_size: body.guests, guest_name: body.name?.trim() ?? '', guest_phone: body.phone?.trim() ?? '',
      notes: body.notes?.trim() ?? '',
    })
    rows.push(entry)
    return plain(entry)
  },

  async call(tenantId: string, id: string, tableId?: string): Promise<WaitlistEntry> {
    await delay()
    const entry = find(id)
    let code = ''
    if (tableId) {
      const plan = await consoleFloorPlanService.layout(tenantId, entry.branch_id)
      code = plan.floors.flatMap((f) => f.tables).find((t) => t.id === tableId)?.code ?? ''
    }
    Object.assign(entry, { status: 'called', called_at: new Date().toISOString(), called_table_code: code })
    return plain(entry)
  },

  async seat(_tenantId: string, id: string, tableIds: string[]): Promise<WaitlistEntry> {
    const entry = find(id)
    const reservation = await mockFloorLive.walkIn(entry.branch_id, {
      tableIds, guests: entry.party_size, name: entry.guest_name, phone: entry.guest_phone, notes: entry.notes,
    })
    Object.assign(entry, { status: 'seated', reservation_id: reservation.id })
    return plain(entry)
  },

  async book(_tenantId: string, id: string, _tableId: string): Promise<WaitlistEntry> {
    await delay()
    const entry = find(id)
    Object.assign(entry, { status: 'booked', reservation_id: `mock-booked-${entry.id}` })
    return plain(entry)
  },

  async remove(id: string): Promise<WaitlistEntry> {
    await delay()
    const entry = find(id)
    entry.status = 'left'
    return plain(entry)
  },

  /** Test hook. */
  reset() {
    rows.length = 0
    seeded.clear()
  },
}
