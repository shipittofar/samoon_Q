/**
 * The waitlist (phase 7): guests waiting for a table at a branch on one of
 * its days. Staff add walk-ins at the door; guests join online for a time
 * that is full. Staff call and seat walk-ins, and book a freed table for
 * online guests; nothing is given away without them.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { mockWaitlist } from '@/lib/mock-waitlist'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

export type WaitlistSource = 'walk_in' | 'online'
/** called: told their table is ready. seated / booked: given a table. left: gave up or taken off. */
export type WaitlistStatus = 'waiting' | 'called' | 'seated' | 'booked' | 'left' | 'expired'

export interface WaitlistEntry {
  id: string
  branch_id: string
  source: WaitlistSource
  status: WaitlistStatus
  /** The branch's local day. */
  date: string
  /** Online: the time they wanted (and HH:MM in the branch's zone); walk-ins: null. */
  wanted_at: string | null
  wanted_time: string | null
  party_size: number
  guest_name: string
  guest_phone: string
  notes: string
  created_at: string
  called_at: string | null
  called_table_code: string
  reservation_id: string | null
}

export interface MyWaitlistEntry extends WaitlistEntry {
  branch_name: string
  /** 1 for the first in line. */
  position: number
}

export interface WaitlistTable {
  id: string
  code: string
  seats: number
  bookable: boolean
}

export interface ConsoleWaitlistEntry extends WaitlistEntry {
  /** Tables staff could give them now (or at the time they wanted), best first. */
  fits: WaitlistTable[]
}

export interface BranchWaitlist {
  date: string
  now: string
  /** Still waiting or called, in order. */
  entries: ConsoleWaitlistEntry[]
  /** The day's other entries, by how they ended. */
  done: Partial<Record<WaitlistStatus, number>>
}

export interface JoinWaitlist {
  branchId: string
  date: string
  time: string
  guests: number
  name: string
  phone: string
  notes?: string
}

export interface WaitlistWalkIn {
  guests: number
  name?: string
  phone?: string
  notes?: string
}

/** Minutes before the time online guests wanted that staff may already seat them (server: EARLY_SEATING). */
export const EARLY_SEATING_MINUTES = 60

/** Whether staff can call and seat the guests now, rather than book ahead for them. */
export function seatableNow(entry: Pick<WaitlistEntry, 'wanted_at'>, now: string): boolean {
  return !entry.wanted_at || Date.parse(entry.wanted_at) <= Date.parse(now) + EARLY_SEATING_MINUTES * 60_000
}

/** Whether a freed table can still be booked ahead for online guests. */
export function bookableAhead(entry: Pick<WaitlistEntry, 'wanted_at'>, now: string): boolean {
  return !!entry.wanted_at && Date.parse(entry.wanted_at) > Date.parse(now)
}

export const waitlistService = {
  // ── Guests ────────────────────────────────────────────────────────────
  async mine(): Promise<MyWaitlistEntry[]> {
    if (USE_MOCK) return mockWaitlist.mine()
    const { data } = await api.get<MyWaitlistEntry[]>(ENDPOINTS.RESERVATIONS.WAITLIST)
    return data
  },

  async join(body: JoinWaitlist): Promise<MyWaitlistEntry> {
    if (USE_MOCK) return mockWaitlist.join(body)
    const { data } = await api.post<MyWaitlistEntry>(ENDPOINTS.RESERVATIONS.WAITLIST, {
      branch_id: body.branchId,
      date: body.date,
      time: body.time,
      party_size: body.guests,
      guest_name: body.name,
      guest_phone: body.phone,
      notes: body.notes ?? '',
    })
    return data
  },

  async leave(id: string): Promise<WaitlistEntry> {
    if (USE_MOCK) return mockWaitlist.leave(id)
    const { data } = await api.post<WaitlistEntry>(ENDPOINTS.RESERVATIONS.WAITLIST_LEAVE(id))
    return data
  },

  // ── Staff ─────────────────────────────────────────────────────────────
  /** ``date``: the branch's local day; omitted, today. */
  async branch(tenantId: string, branchId: string, date?: string): Promise<BranchWaitlist> {
    if (USE_MOCK) return mockWaitlist.branch(tenantId, branchId)
    const { data } = await api.get<BranchWaitlist>(ENDPOINTS.RESERVATIONS.CONSOLE_WAITLIST(tenantId, branchId), {
      params: date ? { date } : undefined,
    })
    return data
  },

  async addWalkIn(tenantId: string, branchId: string, body: WaitlistWalkIn): Promise<WaitlistEntry> {
    if (USE_MOCK) return mockWaitlist.addWalkIn(branchId, body)
    const { data } = await api.post<WaitlistEntry>(ENDPOINTS.RESERVATIONS.CONSOLE_WAITLIST(tenantId, branchId), {
      party_size: body.guests,
      guest_name: body.name ?? '',
      guest_phone: body.phone ?? '',
      notes: body.notes ?? '',
    })
    return data
  },

  /** Their table is ready now; guests with an account are told. */
  async call(tenantId: string, id: string, tableId?: string): Promise<WaitlistEntry> {
    if (USE_MOCK) return mockWaitlist.call(tenantId, id, tableId)
    const { data } = await api.post<WaitlistEntry>(
      ENDPOINTS.RESERVATIONS.CONSOLE_WAITLIST_ACTION(tenantId, id, 'call'), { table_id: tableId ?? null },
    )
    return data
  },

  async seat(tenantId: string, id: string, tableIds: string[]): Promise<WaitlistEntry> {
    if (USE_MOCK) return mockWaitlist.seat(tenantId, id, tableIds)
    const { data } = await api.post<WaitlistEntry>(
      ENDPOINTS.RESERVATIONS.CONSOLE_WAITLIST_ACTION(tenantId, id, 'seat'), { table_ids: tableIds },
    )
    return data
  },

  /** A table freed up at the time online guests wanted: book it for them. */
  async book(tenantId: string, id: string, tableId: string): Promise<WaitlistEntry> {
    if (USE_MOCK) return mockWaitlist.book(tenantId, id, tableId)
    const { data } = await api.post<WaitlistEntry>(
      ENDPOINTS.RESERVATIONS.CONSOLE_WAITLIST_ACTION(tenantId, id, 'book'), { table_id: tableId },
    )
    return data
  },

  async remove(tenantId: string, id: string): Promise<WaitlistEntry> {
    if (USE_MOCK) return mockWaitlist.remove(id)
    const { data } = await api.post<WaitlistEntry>(ENDPOINTS.RESERVATIONS.CONSOLE_WAITLIST_ACTION(tenantId, id, 'remove'))
    return data
  },
}
