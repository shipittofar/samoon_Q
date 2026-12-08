/**
 * Day route on the move (screens 6 and 9): plan what is left from here and
 * now. A stop pinned to a time (a booked table, an appointment) that can no
 * longer be reached is not dropped: its pin is relaxed so the route still
 * shows when the customer would get there, and the stop is reported late so
 * they can move the booking or call.
 */
import { planDay, type DayPlan, type PlanOptions, type PlanTask } from './plan'

/** Arriving this many minutes after the booked time counts as late. */
export const LATE_AFTER_MIN = 5

export interface LateStop {
  /** The booked time, minutes past midnight. */
  at: number
  /** When the customer would get there now. */
  eta: number
}

export interface LivePlan {
  plan: DayPlan
  late: Record<string, LateStop>
}

export function planFromHere(tasks: readonly PlanTask[], options: PlanOptions): LivePlan | null {
  if (!tasks.length) return null
  const pinned = new Map(tasks.filter((t) => t.at != null).map((t) => [t.id, t.at as number]))
  let plan = planDay(tasks, options)
  const missed = new Set(plan.skipped.filter((s) => s.reason === 'not_feasible' && pinned.has(s.taskId)).map((s) => s.taskId))
  if (missed.size) {
    plan = planDay(tasks.map((t) => (missed.has(t.id) ? { ...t, at: null } : t)), options)
  }
  const late: Record<string, LateStop> = {}
  for (const s of plan.stops) {
    const at = pinned.get(s.taskId)
    if (at != null && s.arriveAt - at >= LATE_AFTER_MIN) late[s.taskId] = { at, eta: s.arriveAt }
  }
  return { plan, late }
}
