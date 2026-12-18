// ─── reservation.service.ts ──────────────────────────────────────────────────
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { uploadService, type UploadFileRequest } from '@/services/upload.service'
import { DirectUploadError, uploadError } from '@/lib/upload-errors'
import { MOCK_BRANCHES, MOCK_TENANT_BRANCHES, MOCK_NOTIFICATIONS, MOCK_RESERVATIONS } from '@/lib/mock-data'
import { branchBelongsToMockTenant } from '@/lib/mock-tenant-scope'
import { normalizeDaySlots, slotsFromHours, type DaySlot } from '@/lib/reservation-slots'
import { branchTimeZone, wallClockIn } from '@/lib/datetime'
import { mockTableFor } from '@/lib/mock-reservation-tables'
import { mockFloorLive } from '@/lib/mock-floor-live'
import { mockPlanTableFor } from './floor-plan.service'
import type { Branch, Notification, PaginatedResponse, Reservation, ReservationTable, TableInfo, UpdateProfileRequest, User } from '@/types'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const delay = (ms = 800) => new Promise((r) => setTimeout(r, ms))

export interface CreateReservationPayload {
  branch_id: string
  date: string
  time: string
  guests: number
  name: string
  phone_number: string
  email?: string
  notes?: string
  /** A table the guest chose from the free ones; left out: the best free one. */
  table_id?: string
}

/** Reservation as the backend sends it. */
export interface ReservationApi {
  id: string
  branch_id: string
  branch_name?: string
  business_name?: string
  guest_name: string
  guest_phone: string
  party_size: number
  reserved_at: string
  /** The branch's time zone (IANA). */
  time_zone?: string
  /** In the branch's own time zone. */
  local_date: string
  local_time: string
  local_end_time?: string
  duration_minutes?: number
  max_duration_minutes?: number
  confirmation_code?: string
  customer_id?: string | null
  notes?: string
  status: Reservation['status']
  source?: Reservation['source']
  can_cancel?: boolean
  can_edit?: boolean
  tables?: ReservationTable[]
  created_at: string
}

/** Backend shape → the app's Reservation (date and time as the branch reads them). */
export function normalizeReservation(r: ReservationApi): Reservation {
  return {
    id: r.id,
    branch_id: r.branch_id,
    branch_name: r.branch_name,
    business_name: r.business_name,
    time_zone: r.time_zone,
    date: r.local_date,
    time: r.local_time,
    end_time: r.local_end_time,
    duration_minutes: r.duration_minutes,
    max_duration_minutes: r.max_duration_minutes,
    confirmation_code: r.confirmation_code,
    customer_id: r.customer_id,
    reserved_at: r.reserved_at,
    guests: r.party_size,
    name: r.guest_name,
    phone_number: r.guest_phone,
    notes: r.notes || undefined,
    status: r.status,
    source: r.source ?? 'online',
    can_cancel: r.can_cancel ?? false,
    can_edit: r.can_edit ?? false,
    tables: r.tables ?? [],
    created_at: r.created_at,
  }
}

export const reservationService = {
  async create(payload: CreateReservationPayload): Promise<Reservation> {
    if (USE_MOCK) {
      await delay(1000)
      return {
        id: `res-${Date.now()}`,
        ...payload,
        status: 'confirmed',
        confirmation_code: `SAV-${Math.floor(Math.random() * 9000) + 1000}`,
        tables: mockPlanTableFor(payload.branch_id, payload.guests, payload.table_id) ?? mockTableFor(payload.guests, payload.table_id),
        can_cancel: true,
        can_edit: true,
        created_at: new Date().toISOString(),
      }
    }
    const { data } = await api.post<ReservationApi>(ENDPOINTS.RESERVATIONS.CREATE, {
      branch_id: payload.branch_id,
      date: payload.date,
      time: payload.time,
      party_size: payload.guests,
      guest_name: payload.name,
      guest_phone: payload.phone_number,
      notes: payload.notes ?? '',
      ...(payload.table_id ? { table_id: payload.table_id } : {}),
    })
    return normalizeReservation(data)
  },

  /** The signed-in customer's own reservations, latest first. */
  async getReservations(page = 1): Promise<PaginatedResponse<Reservation>> {
    if (USE_MOCK) {
      await delay(600)
      return { count: MOCK_RESERVATIONS.length, next: null, previous: null, results: MOCK_RESERVATIONS }
    }
    const { data } = await api.get<PaginatedResponse<ReservationApi>>(ENDPOINTS.RESERVATIONS.LIST, { params: { page } })
    return { ...data, results: data.results.map(normalizeReservation) }
  },

  /** The customer calls off their own reservation. */
  async cancelMine(id: string): Promise<Reservation> {
    if (USE_MOCK) return reservationService.cancelReservation(id)
    const { data } = await api.post<ReservationApi>(ENDPOINTS.RESERVATIONS.CANCEL(id))
    return normalizeReservation(data)
  },

  /** The customer moves their own open reservation to another free time ("HH:MM", branch local; same day). */
  async rescheduleMine(id: string, time: string): Promise<Reservation> {
    if (USE_MOCK) {
      await delay(500)
      const res = MOCK_RESERVATIONS.find((r) => r.id === id)
      return { ...(res ?? ({ id, status: 'confirmed', created_at: new Date().toISOString() } as Reservation)), time }
    }
    const { data } = await api.post<ReservationApi>(ENDPOINTS.RESERVATIONS.RESCHEDULE(id), { time })
    return normalizeReservation(data)
  },

  async cancelReservation(id: string, tenantId?: string): Promise<Reservation> {
    if (USE_MOCK) {
      await delay(600)
      const res = MOCK_RESERVATIONS.find((r) => r.id === id)
      if (!res) throw new Error(`Reservation ${id} not found`)
      if (tenantId && !branchBelongsToMockTenant(res.branch_id, tenantId)) {
          throw new Error(`Reservation ${id} not found`)
        }
      return { ...res!, status: 'cancelled' }
    }
    // From the console the business cancels; otherwise the guest does.
    return tenantId ? reservationService.updateStatus(id, 'cancelled') : reservationService.cancelMine(id)
  },

  /** The business moves a reservation on (reservations.manage). */
  async updateStatus(id: string, status: Reservation['status']): Promise<Reservation> {
    if (USE_MOCK) {
      await delay(400)
      const live = mockFloorLive.setStatus(id, status)
      if (live) return live
      const res = MOCK_RESERVATIONS.find((r) => r.id === id)
      if (!res) throw new Error(`Reservation ${id} not found`)
      return { ...res, status }
    }
    const { data } = await api.patch<ReservationApi>(ENDPOINTS.RESERVATIONS.STATUS(id), { status })
    return normalizeReservation(data)
  },

  /** Make one reservation shorter or longer (reservations.manage). */
  async updateDuration(id: string, minutes: number): Promise<Reservation> {
    const { data } = await api.patch<ReservationApi>(ENDPOINTS.RESERVATIONS.DURATION(id), { duration_minutes: minutes })
    return normalizeReservation(data)
  },

  /** Every time of one day with its status; taken ones too, so they can be shown as taken. */
  async getDaySlots(date: string, branchId: string, guests = 1): Promise<DaySlot[]> {
    if (USE_MOCK) {
      await delay(500)
      // Built from the mock branch's own opening hours, like the server does, so every opening time shows.
      const { mockBranchById } = await import('./branch.service')
      const branch = mockBranchById(branchId)
      const clock = wallClockIn(branchTimeZone(branch?.timeZone))
      const slots = slotsFromHours(branch?.businessHours ?? [], date, clock)
      // A couple of booked times, to show how taken times look.
      return slots.map((s) => (s.status === 'available' && (s.time === '13:30' || s.time === '19:00') ? { ...s, status: 'full' as const } : s))
    }
    const { data } = await api.get<unknown>(ENDPOINTS.RESERVATIONS.AVAILABLE_SLOTS, {
      params: { date, branch_id: branchId, guests, detail: 1 },
    })
    return normalizeDaySlots(data)
  },
}

// ─── branch.service.ts ────────────────────────────────────────────────────────
export const branchService = {
  /**
   * Phase Z.1 — kept for the (rare) case a caller genuinely has no tenant
   * context yet — see useBranches() in hooks/index.ts, which falls back to
   * this only while the active tenant is still resolving. `tenantId`
   * omitted returns the legacy, tenant-less MOCK_BRANCHES list — that
   * fallback is intentional and covered by context-integrity.test.ts, not
   * a bug to silently remove here. Prefer getTenantBranches(tenantId)
   * below at any call site that already has a resolved tenant.
   */
  async getBranches(tenantId?: string): Promise<Branch[]> {
    if (USE_MOCK) {
      await delay(400)
      if (tenantId && MOCK_TENANT_BRANCHES[tenantId]) {
        return MOCK_TENANT_BRANCHES[tenantId]
      }
      return MOCK_BRANCHES
    }
    const params = tenantId ? { tenant_id: tenantId } : {}
    const { data } = await api.get<PaginatedResponse<Branch>>(ENDPOINTS.BRANCHES.LIST, { params })
    return data.results
  },

  /**
   * Phase Z.1 — "this tenant's branches," full stop: `tenantId` is
   * required, so a call site using this method can never silently fall
   * back to the tenant-less global MOCK_BRANCHES list the way
   * getBranches(undefined) does. Per docs/BACKEND_CONTRACT.md's
   * `GET /tenants/{tenantId}/branches` (not yet implemented — see
   * API_GAP_REPORT.md) — placeholder boundary, same underlying data as
   * getBranches(tenantId) until that endpoint exists. No route migration
   * here: still called from the exact same /reservation and
   * BranchSelector call sites, just with an unambiguous signature.
   */
  async getTenantBranches(tenantId: string): Promise<Branch[]> {
    return branchService.getBranches(tenantId)
  },

  async getBranch(id: string): Promise<Branch> {
    if (USE_MOCK) {
      await delay(300)
      const branch = MOCK_BRANCHES.find((b) => b.id === id || b.slug === id)
      if (!branch) throw new Error('Branch not found')
      return branch
    }
    const { data } = await api.get<Branch>(ENDPOINTS.BRANCHES.DETAIL(id))
    return data
  },
}

// ─── notification.service.ts ──────────────────────────────────────────────────
export const notificationService = {
  async getNotifications(): Promise<PaginatedResponse<Notification>> {
    if (USE_MOCK) {
      await delay(400)
      return { count: MOCK_NOTIFICATIONS.length, next: null, previous: null, results: MOCK_NOTIFICATIONS }
    }
    const { data } = await api.get<PaginatedResponse<Notification>>(ENDPOINTS.NOTIFICATIONS.LIST)
    return data
  },

  async markRead(id: string): Promise<void> {
    if (USE_MOCK) { await delay(200); return }
    await api.post(ENDPOINTS.NOTIFICATIONS.MARK_READ(id))
  },

  async markAllRead(): Promise<void> {
    if (USE_MOCK) { await delay(300); return }
    await api.post(ENDPOINTS.NOTIFICATIONS.MARK_ALL_READ)
  },

  async registerDevice(token: string, platform: 'web' | 'ios' | 'android'): Promise<void> {
    if (USE_MOCK) { return }
    await api.post(ENDPOINTS.NOTIFICATIONS.REGISTER_DEVICE, { token, platform })
  },
}

// ─── user.service.ts ──────────────────────────────────────────────────────────
export const userService = {
  async updateProfile(data: UpdateProfileRequest): Promise<User> {
    if (USE_MOCK) {
      await delay(800)
      return data as User
    }
    const { data: res } = await api.patch<User>(ENDPOINTS.USERS.UPDATE_PROFILE, data)
    return res
  },

  async getAddresses() {
    const { addressService } = await import('./address.service')
    const res = await addressService.list({ page_size: 50 })
    return res.results
  },

  async createAddress(address: import('@/types/address').UserAddressInput) {
    const { addressService } = await import('./address.service')
    const { buildAddressCreatePayload, assertAddressOwnerProfile } = await import('@/lib/address-profile')
    const { useAuthStore } = await import('@/stores')
    const profile = assertAddressOwnerProfile(useAuthStore.getState().user)
    return addressService.create(buildAddressCreatePayload(address, profile))
  },

  async deleteAddress(id: string) {
    const { addressService } = await import('./address.service')
    return addressService.delete(id)
  },

  async uploadAvatar(
    file: File,
    options?: {
      signal?: AbortSignal
      onSession?: UploadFileRequest['onSession']
      idempotencyKey?: string
    },
  ): Promise<{ avatar_url: string }> {
    const asset = await uploadService.uploadFile({
      file,
      purpose: 'user_avatar',
      signal: options?.signal,
      onSession: options?.onSession,
      idempotencyKey: options?.idempotencyKey,
    })
    if (options?.signal?.aborted) {
      throw new DirectUploadError(uploadError('cancelled', 'uploadErrorCancelled'))
    }
    if (USE_MOCK) {
      return { avatar_url: asset.url }
    }

    const { data } = await api.patch<{ avatar_url?: string; avatar_asset_id?: string }>(
      ENDPOINTS.USERS.AVATAR_UPLOAD,
      { avatar_asset_id: asset.assetId },
    )
    return { avatar_url: data?.avatar_url || asset.url }
  },
}

// ─── tableService ─────────────────────────────────────────────────────────────
const MOCK_TABLE_INFO: Record<string, TableInfo> = {
  '1': { id: 'table-1', number: 1, capacity: 4, section: 'Main Hall', server_name: 'Alex', status: 'occupied' },
  '2': { id: 'table-2', number: 2, capacity: 2, section: 'Window', server_name: 'Maria', status: 'occupied' },
  '3': { id: 'table-3', number: 3, capacity: 6, section: 'Patio', server_name: 'Jordan', status: 'occupied' },
}

export const tableService = {
  async getTableInfo(tableId: string): Promise<TableInfo> {
    if (USE_MOCK) {
      await delay(500)
      const info = MOCK_TABLE_INFO[tableId]
      if (info) return info
      return { id: `table-${tableId}`, number: parseInt(tableId, 10), status: 'occupied' }
    }
    const { data } = await api.get<TableInfo>(ENDPOINTS.TABLE.INFO(tableId))
    return data
  },
}
