/** Salon / clinic appointments (backend: appointments app). Times are in the branch's own zone. */

export type AppointmentStatus = 'pending' | 'confirmed' | 'arrived' | 'completed' | 'cancelled' | 'no_show'

export interface BookableService {
  id: string
  name: string
  description: string
  category: string
  price: string
  price_is_starting: boolean
  currency: string
  duration_minutes: number
  image: string
  available: boolean
}

export interface PublicProvider {
  id: string
  name: string
  title: string
  /** Empty: does every service. */
  service_ids: string[]
}

export interface AppointmentCatalog {
  /** Off when the branch has no active provider or bookable service: book a table instead. */
  enabled: boolean
  auto_confirm: boolean
  services: BookableService[]
  providers: PublicProvider[]
}

export interface FreeTime {
  /** "HH:MM" */
  time: string
  provider_ids: string[]
}

export interface Appointment {
  id: string
  code: string
  tenant_id: string
  branch_id: string
  branch_name: string
  /** The branch's time zone (IANA). */
  time_zone?: string
  business_name: string
  provider_id: string
  provider_name: string
  service_id: string | null
  service_name: string
  price: string
  currency: string
  duration_minutes: number
  starts_at: string
  ends_at: string
  local_date: string
  local_time: string
  local_end_time: string
  guest_name: string
  guest_phone: string
  notes: string
  status: AppointmentStatus
  can_change: boolean
  created_at: string
}

export interface CreateAppointmentPayload {
  branch_id: string
  service_id: string
  /** Omitted: anyone free. */
  provider_id?: string | null
  date: string
  time: string
  guest_name: string
  guest_phone: string
  notes?: string
}

export interface ProviderHoursRow {
  /** 0 = Monday */
  day: number
  open_time: string | null
  close_time: string | null
  is_closed: boolean
}

export interface Provider {
  id: string
  name: string
  title: string
  staff_user_id: string | null
  service_ids: string[]
  hours: ProviderHoursRow[]
  is_active: boolean
  sort_order: number
}

export type ProviderInput = Partial<Omit<Provider, 'id'>> & { name?: string }

export interface AppointmentSettings {
  enabled: boolean
  auto_confirm: boolean
  slot_minutes: number
  lead_minutes: number
  max_days_ahead: number
  reminder_minutes: number
}

export interface ConsoleAppointmentFilters {
  branch_id?: string
  provider_id?: string
  date?: string
  status?: AppointmentStatus
  /** Only the providers linked to my staff account. */
  mine?: boolean
}

export interface ConsoleAppointmentsPage {
  count: number
  results: Appointment[]
  counts: Partial<Record<AppointmentStatus, number>>
  /** Providers linked to my staff account. */
  my_provider_ids?: string[]
  /** I am such a provider and may not manage reservations: I see only my own. */
  own_only?: boolean
}

/** What the console may do next (mirrors the backend's TRANSITIONS). */
export const APPOINTMENT_NEXT: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['arrived', 'completed', 'no_show', 'cancelled'],
  arrived: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  no_show: [],
}
