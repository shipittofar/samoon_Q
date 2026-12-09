/**
 * Route alerts (phase 1): what the server keeps of the day route while the
 * customer is on it — the stops not yet done, their planned times and the
 * customer's own bookings, never a location. The server sends "time to go",
 * "your order is ready" and "you may be late" from it (backend day_route app).
 *
 * The planned times come from the plan worked out when something happened
 * (start, a stop done, "here", a booking made or moved). The signature leaves
 * the times out, so the half-minute refresh on the move does not send it again.
 */
import type { PlannedStop } from './plan'
import type { StopBooking } from '@/stores/day-plan-store'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface RouteAlertBooking {
  kind: StopBooking['kind']
  id: string
}

export interface RouteAlertStop {
  task_id: string
  place: string
  branch_id: string | null
  /** Minutes past the day's midnight: when the visit starts. */
  arrive_min: number
  /** The latest time to set off from the stop before. */
  leave_min: number
  travel_min: number
  bookings: RouteAlertBooking[]
}

export interface RouteAlertPayload {
  day: string
  tz: string
  lead_minutes: number
  stops: RouteAlertStop[]
}

export interface RouteAlertInput {
  day: string
  lead: number
  /** The remaining stops, in route order. */
  stops: readonly PlannedStop[]
  bookings: Record<string, StopBooking[]>
  here: string | null
  tz?: string
}

export function deviceZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tehran'
  } catch {
    return 'Asia/Tehran'
  }
}

export function routeAlertPayload(input: RouteAlertInput): { payload: RouteAlertPayload; signature: string } {
  const stops = input.stops.map((s): RouteAlertStop => {
    const own = (input.bookings[s.taskId] ?? []).filter((b) => b.day === input.day && !!b.id && UUID.test(b.id))
    const arrive = Math.max(0, Math.round(s.startAt))
    return {
      task_id: s.taskId,
      place: s.candidate.tenantName.slice(0, 150),
      branch_id: UUID.test(s.candidate.branchId) ? s.candidate.branchId : null,
      arrive_min: arrive,
      leave_min: Math.max(0, arrive - Math.round(s.travelMin)),
      travel_min: Math.max(0, Math.round(s.travelMin)),
      bookings: own.map((b) => ({ kind: b.kind, id: b.id as string })),
    }
  })
  const signature = JSON.stringify([
    input.day,
    input.lead,
    input.here,
    input.stops.map((s) => [
      s.taskId,
      (input.bookings[s.taskId] ?? []).filter((b) => b.day === input.day).map((b) => [b.kind, b.id ?? b.ref, b.at]),
    ]),
  ])
  return {
    payload: { day: input.day, tz: input.tz ?? deviceZone(), lead_minutes: input.lead, stops },
    signature,
  }
}
