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

/** How many minutes before the planned time to set off the "time to go" alert comes. */
export const ALERT_LEADS = [5, 10, 15] as const
export type AlertLead = (typeof ALERT_LEADS)[number]

/** A reservation or order made from the route for one stop. */
export interface StopBooking {
  kind: 'reservation' | 'order' | 'appointment'
  /** "HH:MM": the table or appointment time, or when the order should be ready. */
  at: string
  /** Confirmation code or order number. */
  ref: string
  status: string
  /** "YYYY-MM-DD" it was made for; older ones are dropped. */
  day: string
  /** Reservation, appointment or order id: to move it when running late (screen 9),
   *  and for the route alerts (a ready order on the route). */
  id?: string
  guests?: number
  /** Appointment: the service and person, to find another free time with them. */
  serviceId?: string
  providerId?: string
  branchId?: string
}

/** On-the-move progress: stops finished today. */
export interface RouteProgress {
  /** "YYYY-MM-DD"; progress from another day is ignored. */
  day: string
  done: string[]
  /** When each stop was done (ISO), for the end-of-day summary. */
  doneAt?: Record<string, string>
  startedAt?: string
  /** The stop the customer said they reached (screen 8). */
  here?: string | null
}

interface DayPlanState {
  tasks: PlanTaskSpec[]
  /** Screen 6: the route is under way ("on the move" view). */
  moving: boolean
  progress: RouteProgress | null
  startMoving: (day: string) => void
  stopMoving: () => void
  markDone: (taskId: string, day: string) => void
  undoDone: (taskId: string) => void
  markHere: (taskId: string | null) => void
  updateBooking: (taskId: string, ref: string, patch: Partial<StopBooking>) => void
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
  /** Route alerts (signed in, on the move): the "time to go" lead time. */
  alertLead: AlertLead
  setAlertLead: (v: AlertLead) => void
}

let seq = 0
const newId = () => `task-${Date.now().toString(36)}-${(seq++).toString(36)}`

export const useDayPlanStore = create<DayPlanState>()(
  persist(
    (set, get) => ({
      tasks: [],
      saved: [],
      moving: false,
      progress: null,
      startMoving: (day) =>
        set((s) => ({
          moving: true,
          progress: s.progress?.day === day ? s.progress : { day, done: [], doneAt: {}, startedAt: new Date().toISOString(), here: null },
        })),
      stopMoving: () => set({ moving: false }),
      markDone: (taskId, day) =>
        set((s) => {
          const same = s.progress?.day === day ? s.progress : null
          const done = same?.done ?? []
          return {
            progress: {
              ...same,
              day,
              done: done.includes(taskId) ? done : [...done, taskId],
              doneAt: { ...same?.doneAt, [taskId]: new Date().toISOString() },
              here: same?.here === taskId ? null : same?.here ?? null,
            },
          }
        }),
      undoDone: (taskId) =>
        set((s) => (s.progress ? { progress: { ...s.progress, done: s.progress.done.filter((id) => id !== taskId) } } : s)),
      markHere: (taskId) => set((s) => (s.progress ? { progress: { ...s.progress, here: taskId } } : s)),
      updateBooking: (taskId, ref, patch) =>
        set((s) => ({
          bookings: { ...s.bookings, [taskId]: (s.bookings[taskId] ?? []).map((b) => (b.ref === ref ? { ...b, ...patch } : b)) },
        })),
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
        if (route) set({ tasks: route.tasks.map((t) => ({ ...t, id: newId() })), moving: false, progress: null })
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
          const progress = s.progress ? { ...s.progress, done: s.progress.done.filter((d) => d !== id) } : null
          return { tasks: s.tasks.filter((t) => t.id !== id), bookings, progress }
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
      clear: () => set({ tasks: [], bookings: {}, moving: false, progress: null }),
      setOptimizeOrder: (optimizeOrder) => set({ optimizeOrder }),
      setReturnToStart: (returnToStart) => set({ returnToStart }),
      alertLead: 10,
      setAlertLead: (alertLead) => set({ alertLead }),
    }),
    {
      name: 'samoon-day-plan',
      version: 3,
      // Progress is kept so coming back from the navigation app (or a reload) lands on the same stop.
      partialize: (s) => ({
        tasks: s.tasks, saved: s.saved, bookings: s.bookings, optimizeOrder: s.optimizeOrder, returnToStart: s.returnToStart,
        moving: s.moving, progress: s.progress, alertLead: s.alertLead,
      }),
      migrate: (old) => ({ saved: [], bookings: {}, moving: false, progress: null, ...(old as object) }) as never,
    },
  ),
)
