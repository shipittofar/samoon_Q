/** Salon / clinic appointments: booking (customer) and running them (console). */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { MOCK_BRANCH_ITEMS } from '@/lib/mock-data'
import { useAuthStore } from '@/stores'
import type {
  Appointment,
  AppointmentCatalog,
  AppointmentSettings,
  AppointmentStatus,
  ConsoleAppointmentFilters,
  ConsoleAppointmentsPage,
  CreateAppointmentPayload,
  FreeTime,
  Provider,
  ProviderInput,
} from '@/types/appointment'
import type { PaginatedResponse } from '@/types'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const delay = (ms = 400) => new Promise<void>((r) => setTimeout(r, ms))

// ── Mock (NEXT_PUBLIC_USE_MOCK): the Glow Studio demo salon takes appointments ──

const MOCK_HOURS = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open_time: '10:00', close_time: '20:00', is_closed: day === 4 }))
const mock = {
  providers: [
    { id: 'prov-sara', name: 'Sara', title: 'Senior stylist', staff_user_id: null, service_ids: [], hours: MOCK_HOURS, is_active: true, sort_order: 0 },
    { id: 'prov-mina', name: 'Mina', title: 'Nail artist', staff_user_id: null, service_ids: ['glow-4'], hours: MOCK_HOURS, is_active: true, sort_order: 1 },
  ] as Provider[],
  settings: { enabled: true, auto_confirm: true, slot_minutes: 15, lead_minutes: 30, max_days_ahead: 30, reminder_minutes: 60 } as AppointmentSettings,
  appointments: [] as Appointment[],
}

const pad = (n: number) => String(n).padStart(2, '0')
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const toClock = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`

function mockCatalog(branchId: string): AppointmentCatalog {
  const items = (MOCK_BRANCH_ITEMS[branchId] ?? []).filter((i) => i.item_kind === 'service' || i.item_kind === 'package')
  const on = branchId.startsWith('branch-glow') && mock.settings.enabled && items.length > 0
  return {
    enabled: on,
    auto_confirm: mock.settings.auto_confirm,
    services: on
      ? items.map((i) => ({
          id: i.id, name: i.name, description: i.description ?? '', category: '', price: String(i.price),
          price_is_starting: Boolean(i.attributes?.price_is_starting), currency: 'USD',
          duration_minutes: Number(i.attributes?.duration_minutes ?? 30), image: i.image ?? '', available: true,
        }))
      : [],
    providers: on ? mock.providers.filter((p) => p.is_active).map(({ id, name, title, service_ids }) => ({ id, name, title, service_ids })) : [],
  }
}

function mockTimes(branchId: string, serviceId: string, date: string, providerId?: string, excludeId?: string): FreeTime[] {
  const cat = mockCatalog(branchId)
  const service = cat.services.find((s) => s.id === serviceId)
  if (!service) return []
  const who = cat.providers.filter((p) => (!providerId || p.id === providerId) && (!p.service_ids.length || p.service_ids.includes(serviceId)))
  const out: FreeTime[] = []
  for (let m = 10 * 60; m + service.duration_minutes <= 20 * 60; m += mock.settings.slot_minutes) {
    const free = who.filter((p) => !mock.appointments.some((a) =>
      a.id !== excludeId && a.provider_id === p.id && a.local_date === date && ['pending', 'confirmed', 'arrived'].includes(a.status)
      && toMin(a.local_time) < m + service.duration_minutes && toMin(a.local_end_time) > m))
    if (free.length) out.push({ time: toClock(m), provider_ids: free.map((p) => p.id) })
  }
  return out
}

// ── Customer ─────────────────────────────────────────────────────────────────

export const appointmentService = {
  async catalog(branchId: string): Promise<AppointmentCatalog> {
    if (USE_MOCK) {
      await delay(200)
      return mockCatalog(branchId)
    }
    const { data } = await api.get<AppointmentCatalog>(ENDPOINTS.APPOINTMENTS.CATALOG(branchId))
    return data
  },

  /** `excludeId`: moving that appointment, so its own time is not taken. */
  async freeTimes(params: { branchId: string; serviceId: string; date: string; providerId?: string; excludeId?: string }): Promise<FreeTime[]> {
    if (USE_MOCK) {
      await delay(250)
      return mockTimes(params.branchId, params.serviceId, params.date, params.providerId, params.excludeId)
    }
    const { data } = await api.get<FreeTime[]>(ENDPOINTS.APPOINTMENTS.AVAILABLE_TIMES, {
      params: {
        branch_id: params.branchId, service_id: params.serviceId, date: params.date,
        ...(params.providerId ? { provider_id: params.providerId } : {}),
        ...(params.excludeId ? { exclude_id: params.excludeId } : {}),
      },
    })
    return data
  },

  async book(payload: CreateAppointmentPayload): Promise<Appointment> {
    if (USE_MOCK) {
      await delay(500)
      const cat = mockCatalog(payload.branch_id)
      const service = cat.services.find((s) => s.id === payload.service_id)
      const free = mockTimes(payload.branch_id, payload.service_id, payload.date, payload.provider_id ?? undefined)
        .find((f) => f.time === payload.time)
      if (!service || !free) throw Object.assign(new Error('taken'), { response: { data: { error: { code: 'appointment_time_unavailable' } } } })
      const provider = mock.providers.find((p) => p.id === free.provider_ids[0])!
      const id = `appt-${Date.now()}`
      const row: Appointment = {
        id, code: id.slice(-8).toUpperCase(), tenant_id: 'tenant-glow', branch_id: payload.branch_id, branch_name: 'Glow Studio',
        business_name: 'Glow Studio', provider_id: provider.id, provider_name: provider.name, service_id: service.id,
        service_name: service.name, price: service.price, currency: service.currency, duration_minutes: service.duration_minutes,
        starts_at: `${payload.date}T${payload.time}:00`, ends_at: '', local_date: payload.date, local_time: payload.time,
        local_end_time: toClock(toMin(payload.time) + service.duration_minutes), guest_name: payload.guest_name,
        guest_phone: payload.guest_phone, notes: payload.notes ?? '', status: mock.settings.auto_confirm ? 'confirmed' : 'pending',
        can_change: true, created_at: new Date().toISOString(),
      }
      mock.appointments.push(row)
      return row
    }
    const { data } = await api.post<Appointment>(ENDPOINTS.APPOINTMENTS.MINE, payload)
    return data
  },

  async mine(page = 1): Promise<PaginatedResponse<Appointment>> {
    if (USE_MOCK) {
      await delay(200)
      const results = [...mock.appointments].reverse()
      return { count: results.length, next: null, previous: null, results }
    }
    const { data } = await api.get<PaginatedResponse<Appointment>>(ENDPOINTS.APPOINTMENTS.MINE, { params: { page } })
    return data
  },

  async cancel(id: string): Promise<Appointment> {
    if (USE_MOCK) return mockSet(id, { status: 'cancelled', can_change: false })
    const { data } = await api.post<Appointment>(ENDPOINTS.APPOINTMENTS.CANCEL(id))
    return data
  },

  /** Another free time with the same person ("HH:MM", branch local; same day unless `date`). */
  async reschedule(id: string, time: string, date?: string): Promise<Appointment> {
    if (USE_MOCK) {
      const row = mock.appointments.find((a) => a.id === id)
      return mockSet(id, { local_time: time, local_end_time: toClock(toMin(time) + (row?.duration_minutes ?? 30)), ...(date ? { local_date: date } : {}) })
    }
    const { data } = await api.post<Appointment>(ENDPOINTS.APPOINTMENTS.RESCHEDULE(id), { time, ...(date ? { date } : {}) })
    return data
  },
}

async function mockSet(id: string, patch: Partial<Appointment>): Promise<Appointment> {
  await delay(300)
  const row = mock.appointments.find((a) => a.id === id)
  if (!row) throw Object.assign(new Error('missing'), { response: { status: 404 } })
  Object.assign(row, patch)
  return { ...row }
}

// ── Console ──────────────────────────────────────────────────────────────────

export const consoleAppointmentService = {
  async list(tenantId: string, filters: ConsoleAppointmentFilters): Promise<ConsoleAppointmentsPage> {
    if (USE_MOCK) {
      await delay(250)
      // The demo console user manages everything: linked providers only narrow the view when asked.
      const me = useAuthStore.getState().user?.id
      const mine = mock.providers.filter((p) => me && p.staff_user_id === me).map((p) => p.id)
      const rows = mock.appointments.filter((a) =>
        (!filters.date || a.local_date === filters.date) && (!filters.provider_id || a.provider_id === filters.provider_id)
        && (!filters.mine || mine.includes(a.provider_id)))
      const counts: ConsoleAppointmentsPage['counts'] = {}
      for (const a of rows) counts[a.status] = (counts[a.status] ?? 0) + 1
      const results = rows.filter((a) => !filters.status || a.status === filters.status).sort((a, b) => a.local_time.localeCompare(b.local_time))
      return { count: results.length, results, counts, my_provider_ids: mine, own_only: false }
    }
    const { data } = await api.get<ConsoleAppointmentsPage>(ENDPOINTS.APPOINTMENTS.CONSOLE_LIST(tenantId), {
      params: { ...filters, page_size: 200 },
    })
    return data
  },

  async setStatus(id: string, status: AppointmentStatus): Promise<Appointment> {
    if (USE_MOCK) return mockSet(id, { status, can_change: status === 'pending' || status === 'confirmed' })
    const { data } = await api.patch<Appointment>(ENDPOINTS.APPOINTMENTS.STATUS(id), { status })
    return data
  },

  async providers(tenantId: string, branchId: string): Promise<Provider[]> {
    if (USE_MOCK) {
      await delay(200)
      return mock.providers.map((p) => ({ ...p }))
    }
    const { data } = await api.get<Provider[]>(ENDPOINTS.APPOINTMENTS.PROVIDERS(tenantId, branchId))
    return data
  },

  async saveProvider(tenantId: string, branchId: string, input: ProviderInput, id?: string): Promise<Provider> {
    if (USE_MOCK) {
      await delay(300)
      const existing = id ? mock.providers.find((p) => p.id === id) : undefined
      if (existing) return Object.assign(existing, input)
      const row: Provider = {
        id: `prov-${Date.now()}`, name: '', title: '', staff_user_id: null, service_ids: [], hours: [], is_active: true,
        sort_order: mock.providers.length, ...input,
      }
      mock.providers.push(row)
      return row
    }
    const { data } = id
      ? await api.patch<Provider>(ENDPOINTS.APPOINTMENTS.PROVIDER(tenantId, branchId, id), input)
      : await api.post<Provider>(ENDPOINTS.APPOINTMENTS.PROVIDERS(tenantId, branchId), input)
    return data
  },

  /** Deleted, or switched off when it already has appointments. */
  async removeProvider(tenantId: string, branchId: string, id: string): Promise<{ deleted: boolean }> {
    if (USE_MOCK) {
      await delay(200)
      const busy = mock.appointments.some((a) => a.provider_id === id)
      if (busy) mock.providers.forEach((p) => { if (p.id === id) p.is_active = false })
      else mock.providers = mock.providers.filter((p) => p.id !== id)
      return { deleted: !busy }
    }
    const { data } = await api.delete<{ deleted: boolean }>(ENDPOINTS.APPOINTMENTS.PROVIDER(tenantId, branchId, id))
    return data
  },

  async settings(tenantId: string, branchId: string): Promise<AppointmentSettings> {
    if (USE_MOCK) {
      await delay(150)
      return { ...mock.settings }
    }
    const { data } = await api.get<AppointmentSettings>(ENDPOINTS.APPOINTMENTS.SETTINGS(tenantId, branchId))
    return data
  },

  async saveSettings(tenantId: string, branchId: string, patch: Partial<AppointmentSettings>): Promise<AppointmentSettings> {
    if (USE_MOCK) {
      await delay(250)
      Object.assign(mock.settings, patch)
      return { ...mock.settings }
    }
    const { data } = await api.put<AppointmentSettings>(ENDPOINTS.APPOINTMENTS.SETTINGS(tenantId, branchId), patch)
    return data
  },
}
