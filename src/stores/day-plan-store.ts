'use client'

/**
 * Day route — the stops the customer picked and the planner options, kept on
 * the device so the route survives a reload. No positions stored.
 * Routes the customer saves stay too (newest first), to start again later.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { PlanTaskSpec } from '@/lib/planner/candidates'
import { MAX_TASKS } from '@/lib/planner/plan'

export interface PickedPlace {
  tenantId: string
  tenantName: string
  branchId: string
  branchName?: string
}

export interface SavedRoute {
  id: string
  savedAt: string
  tasks: PlanTaskSpec[]
}

export const MAX_SAVED_ROUTES = 5

/** A reservation or order made from the route for one stop. */
export interface StopBooking {
  kind: 'reservation' | 'order'
  /** "HH:MM": the table time, or when the order should be ready. */
  at: string
  /** Confirmation code or order number. */
  ref: string
  status: string
  /** "YYYY-MM-DD" it was made for; older ones are dropped. */
  day: string
}

interface DayPlanState {
  tasks: PlanTaskSpec[]
  saved: SavedRoute[]
  /** Adds a picked branch; false when the route is full or already has it. */
  addPlace: (place: PickedPlace) => boolean
  hasBranch: (branchId: string) => boolean
  saveRoute: () => void
  loadRoute: (id: string) => void
  forgetRoute: (id: string) => void
  bookings: Record<string, StopBooking[]>
  addBooking: (taskId: string, booking: StopBooking) => void
  optimizeOrder: boolean
  returnToStart: boolean
  addTask: (task: Omit<PlanTaskSpec, 'id'>) => boolean
  updateTask: (id: string, patch: Partial<Omit<PlanTaskSpec, 'id'>>) => void
  removeTask: (id: string) => void
  moveTask: (id: string, delta: -1 | 1) => void
  clear: () => void
  setOptimizeOrder: (v: boolean) => void
  setReturnToStart: (v: boolean) => void
}

let seq = 0
const newId = () => `task-${Date.now().toString(36)}-${(seq++).toString(36)}`

export const useDayPlanStore = create<DayPlanState>()(
  persist(
    (set, get) => ({
      tasks: [],
      saved: [],
      addPlace: (place) => {
        if (get().hasBranch(place.branchId)) return false
        return get().addTask({ kind: 'business', label: place.tenantName, tenantId: place.tenantId, branchId: place.branchId })
      },
      hasBranch: (branchId) => get().tasks.some((t) => t.branchId === branchId),
      saveRoute: () => {
        const tasks = get().tasks
        if (!tasks.length) return
        const key = JSON.stringify(tasks.map((t) => t.branchId ?? t.label))
        const others = get().saved.filter((r) => JSON.stringify(r.tasks.map((t) => t.branchId ?? t.label)) !== key)
        set({ saved: [{ id: newId(), savedAt: new Date().toISOString(), tasks }, ...others].slice(0, MAX_SAVED_ROUTES) })
      },
      loadRoute: (id) => {
        const route = get().saved.find((r) => r.id === id)
        if (route) set({ tasks: route.tasks.map((t) => ({ ...t, id: newId() })) })
      },
      forgetRoute: (id) => set((s) => ({ saved: s.saved.filter((r) => r.id !== id) })),
      bookings: {},
      addBooking: (taskId, booking) =>
        set((s) => {
          // A route is for one day: bookings from another day are forgotten.
          const kept = Object.fromEntries(
            Object.entries(s.bookings)
              .map(([id, list]) => [id, list.filter((b) => b.day === booking.day)] as const)
              .filter(([, list]) => list.length > 0),
          )
          return { bookings: { ...kept, [taskId]: [...(kept[taskId] ?? []), booking] } }
        }),
      optimizeOrder: true,
      returnToStart: false,
      addTask: (task) => {
        if (get().tasks.length >= MAX_TASKS) return false
        set((s) => ({ tasks: [...s.tasks, { ...task, id: newId() }] }))
        return true
      },
      updateTask: (id, patch) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      removeTask: (id) =>
        set((s) => {
          const { [id]: _gone, ...bookings } = s.bookings
          return { tasks: s.tasks.filter((t) => t.id !== id), bookings }
        }),
      moveTask: (id, delta) =>
        set((s) => {
          const i = s.tasks.findIndex((t) => t.id === id)
          const j = i + delta
          if (i < 0 || j < 0 || j >= s.tasks.length) return s
          const tasks = [...s.tasks]
          ;[tasks[i], tasks[j]] = [tasks[j], tasks[i]]
          return { tasks }
        }),
      clear: () => set({ tasks: [], bookings: {} }),
      setOptimizeOrder: (optimizeOrder) => set({ optimizeOrder }),
      setReturnToStart: (returnToStart) => set({ returnToStart }),
    }),
    {
      name: 'samoon-day-plan',
      version: 2,
      partialize: (s) => ({ tasks: s.tasks, saved: s.saved, bookings: s.bookings, optimizeOrder: s.optimizeOrder, returnToStart: s.returnToStart }),
      migrate: (old) => ({ saved: [], bookings: {}, ...(old as object) }) as never,
    },
  ),
)
