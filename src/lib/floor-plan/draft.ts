/**
 * Unsaved floor plan edits kept in the browser, so a closed tab or a crash
 * does not lose them. A draft only applies to the saved version it was made
 * from; one made from an older version is dropped.
 */
import type { PlanFloor } from '@/types/floor-plan'

export interface FloorPlanDraft {
  version: number
  at: string
  floors: PlanFloor[]
}

const key = (branchId: string) => `samoon:floor-plan-draft:${branchId}`

export function writeDraft(branchId: string, version: number, floors: PlanFloor[]): void {
  try {
    localStorage.setItem(key(branchId), JSON.stringify({ version, at: new Date().toISOString(), floors }))
  } catch {
    // Full or blocked storage: the editor still works, only without a draft.
  }
}

export function clearDraft(branchId: string): void {
  try {
    localStorage.removeItem(key(branchId))
  } catch {
    /* ignore */
  }
}

/** The draft for this branch, if it was made from the plan's version and differs from it. */
export function readDraft(branchId: string, plan: { version: number; floors: PlanFloor[] }): FloorPlanDraft | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(key(branchId))
    if (!raw) return null
    const draft = JSON.parse(raw) as FloorPlanDraft
    if (draft.version !== plan.version || !Array.isArray(draft.floors)) {
      localStorage.removeItem(key(branchId))
      return null
    }
    return JSON.stringify(draft.floors) === JSON.stringify(plan.floors) ? null : draft
  } catch {
    return null
  }
}
