/**
 * Live platform numbers for the dashboard (GET /superadmin/stats/).
 *
 * Widgets compute synchronously, so the numbers live in a tiny store: the
 * dashboard loads them once (and on refresh), widgets read the snapshot, and
 * React re-renders via ./use-live-stats when it changes. No React here: the
 * widget registry is also loaded on the server (src/instrumentation.ts).
 */
import { superadminService, type PlatformStats } from '@/services/superadmin.service'

export type LiveStatsState =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; data: PlatformStats }
  | { status: 'error' }

let state: LiveStatsState = { status: 'idle' }
const listeners = new Set<() => void>()

function set(next: LiveStatsState) {
  state = next
  listeners.forEach((l) => l())
}

export function getLiveStats(): LiveStatsState {
  return state
}

export async function loadLiveStats(): Promise<void> {
  if (state.status === 'loading') return
  set({ status: 'loading' })
  try {
    set({ status: 'ready', data: await superadminService.platformStats() })
  } catch {
    set({ status: 'error' })
  }
}

export function subscribeLiveStats(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Test helper. */
export function __setLiveStatsForTests(next: LiveStatsState) {
  set(next)
}
