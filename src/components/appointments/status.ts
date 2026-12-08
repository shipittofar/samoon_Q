import type { AppointmentStatus } from '@/types/appointment'

export const STATUS_TONE: Record<AppointmentStatus, string> = {
  pending: 'bg-[var(--warning-subtle)] text-[var(--warning-text)]',
  confirmed: 'bg-[var(--accent-subtle)] text-[var(--accent-text)]',
  arrived: 'bg-[var(--success-subtle)] text-[var(--success-text)]',
  completed: 'bg-[var(--card-hover)] text-[var(--fg-muted)]',
  cancelled: 'bg-[var(--danger-subtle)] text-[var(--danger-text)]',
  no_show: 'bg-[var(--danger-subtle)] text-[var(--danger-text)]',
}

/** yyyy-mm-dd in the viewer's calendar. */
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const shiftDay = (iso: string, days: number) => {
  const [y, m, d] = iso.split('-').map(Number)
  return isoDay(new Date(y, m - 1, d + days))
}

/** Server refusals a person can act on (core/exceptions/appointments.py). */
export const APPOINTMENT_REFUSALS = [
  'appointment_time_unavailable',
  'appointment_already_booked',
  'appointment_service_unavailable',
  'appointment_provider_unavailable',
  'appointments_disabled',
  'appointment_not_changeable',
] as const

export function refusalCode(err: unknown): string | undefined {
  return (err as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code
}
