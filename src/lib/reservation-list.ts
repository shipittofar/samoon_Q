/** Which days the console reservation list asks for. */
import type { AdminReservationFilters } from '@/types'

/** "upcoming": today and later; "day": one day at a time. */
export type ReservationListView = 'upcoming' | 'day'

/** A date as YYYY-MM-DD on the viewer's own calendar (the business's day, not UTC's). */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function reservationListDates(
  view: ReservationListView,
  day: string,
  today: string,
): Pick<AdminReservationFilters, 'date' | 'date_from'> {
  return view === 'upcoming' ? { date_from: today } : { date: day }
}
