'use client'

/**
 * Today's route, on every public page while the customer has one (screen 2):
 * a slim tab stuck to the page's end edge (left in Persian/Arabic, right in
 * English) with the number of stops. Tap it, or pull it inward, and a small
 * drawer slides out with the stops and a way to the route page. Drag it up or
 * down to move it out of the way; the spot is kept on the device.
 *
 * It takes no room at the bottom of the page, so it stays even while the
 * cart's floating bar is showing. Hidden on the route page itself, on
 * console, admin, sign-in and checkout pages.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Check, Route, X } from 'lucide-react'
import { useDayPlanStore } from '@/stores/day-plan-store'
import { useDateTime } from '@/i18n/hooks'

const HIDDEN_PREFIXES = [
  '/plan', '/console', '/platform-admin', '/dashboard', '/business', '/login', '/register',
  '/verify', '/verify-otp', '/forgot-password', '/complete-profile', '/checkout', '/cart',
]

export function routeBarHidden(pathname: string | null | undefined): boolean {
  const path = (pathname ?? '/').split(/[?#]/)[0]!
  return HIDDEN_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))
}

const TOP_KEY = 'samoon.routeTab.top'
/** The tab's middle, as a share of the window height. */
const DEFAULT_TOP = 0.6
const MIN_TOP = 0.15
const MAX_TOP = 0.85
/** Pixels of movement before a press counts as a drag. */
const DRAG_SLOP = 6
/** Pixels pulled inward that open the drawer. */
const PULL_OPEN = 24

function clampTop(v: number): number {
  return Math.min(MAX_TOP, Math.max(MIN_TOP, v))
}

function readTop(): number {
  try {
    const v = Number(window.localStorage.getItem(TOP_KEY))
    return v > 0 ? clampTop(v) : DEFAULT_TOP
  } catch {
    return DEFAULT_TOP
  }
}

function isRtl(): boolean {
  return typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
}

export function RouteBar() {
  const t = useTranslations('planner')
  const pathname = usePathname()
  const dt = useDateTime()
  const tasks = useDayPlanStore((s) => s.tasks)
  const progress = useDayPlanStore((s) => s.progress)
  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false)
  const [top, setTop] = useState(DEFAULT_TOP)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ x: number; y: number; top: number; mode: 'none' | 'move' | 'pull' } | null>(null)
  const tabRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setMounted(true)
    setTop(readTop())
  }, [])

  // A new page closes the drawer.
  useEffect(() => setOpen(false), [pathname])

  const close = useCallback(() => {
    setOpen(false)
    tabRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  const count = tasks.length
  if (!mounted || count === 0 || routeBarHidden(pathname)) return null

  const today = new Date().toISOString().slice(0, 10)
  const done = new Set(progress && progress.day === today ? progress.done : [])

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, top, mode: 'none' }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (d.mode === 'none') {
      if (Math.abs(dy) > DRAG_SLOP && Math.abs(dy) > Math.abs(dx)) {
        d.mode = 'move'
        setDragging(true)
      } else if (Math.abs(dx) > DRAG_SLOP) {
        d.mode = 'pull'
      }
    }
    if (d.mode === 'move') {
      setTop(clampTop(d.top + dy / window.innerHeight))
    } else if (d.mode === 'pull') {
      // The tab sits on the left edge in RTL, on the right in LTR.
      const inward = isRtl() ? dx : -dx
      if (inward > PULL_OPEN) {
        drag.current = null
        setOpen(true)
      }
    }
  }

  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.mode === 'move') {
      setDragging(false)
      setTop((v) => {
        try { window.localStorage.setItem(TOP_KEY, String(v)) } catch { /* private mode */ }
        return v
      })
    } else if (d.mode === 'none') {
      setOpen(true)
    }
  }

  // Keyboard and assistive tech: a plain click (no pointer press before it).
  const onClick = (e: React.MouseEvent) => {
    if (e.detail === 0) setOpen(true)
  }

  return (
    <>
      <button
        ref={tabRef}
        type="button"
        data-testid="route-bar"
        aria-label={t('routeBarStops', { count })}
        aria-expanded={open}
        aria-controls="route-drawer"
        title={t('routeTabHint')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
        style={{ top: `${top * 100}%` }}
        className={`fixed end-0 z-40 -translate-y-1/2 touch-none select-none ps-2 py-1 outline-none ${open ? 'pointer-events-none opacity-0' : ''} transition-opacity motion-reduce:transition-none`}
      >
        <span
          className={`flex w-7 flex-col items-center gap-1 rounded-s-xl bg-[var(--accent)] py-2.5 text-[var(--accent-fg)] shadow-md ${dragging ? 'scale-105 cursor-grabbing' : 'cursor-pointer'} transition-transform motion-reduce:transition-none`}
        >
          <Route className="h-4 w-4" aria-hidden="true" />
          <span className="text-xs font-semibold tabular-nums leading-none">{count}</span>
          <span className="mt-0.5 h-3 w-0.5 rounded-full bg-[var(--accent-fg)]/50" aria-hidden="true" />
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-40 bg-black/20" onClick={close} aria-hidden="true" data-testid="route-drawer-backdrop" />
      )}

      <div
        id="route-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={t('routeBarAria')}
        aria-hidden={!open}
        inert={!open}
        className={`fixed end-0 z-50 flex max-h-[70vh] w-[min(18rem,85vw)] -translate-y-1/2 flex-col rounded-s-2xl bg-[var(--card)] shadow-xl transition-[translate,visibility] duration-200 motion-reduce:transition-none ${open ? 'visible translate-x-0' : 'invisible ltr:translate-x-full rtl:-translate-x-full'}`}
        style={{ top: `${clampTop(top) * 100}%` }}
      >
        <div className="flex items-center gap-2 px-4 pt-3 pb-2">
          <Route className="h-4 w-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--fg)]">{t('routeBarStops', { count })}</p>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label={t('routeTabClose')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--fg-muted)] hover:bg-[var(--bg-muted)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <ol className="min-h-0 flex-1 overflow-y-auto px-4">
          {tasks.map((task, i) => {
            const isDone = done.has(task.id)
            return (
              <li key={task.id} className="flex items-center gap-2.5 py-1.5">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${isDone ? 'bg-[var(--success)] text-[var(--success-fg)]' : 'border border-[var(--accent)] text-[var(--accent-text)]'}`}
                  aria-hidden="true"
                >
                  {isDone ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className={`min-w-0 flex-1 truncate text-sm ${isDone ? 'text-[var(--fg-muted)] line-through' : 'text-[var(--fg)]'}`}>{task.label}</span>
                {task.at && <span className="shrink-0 text-xs tabular-nums text-[var(--fg-muted)]">{dt.clock(task.at)}</span>}
              </li>
            )
          })}
        </ol>
        <div className="p-3">
          <Link
            href="/plan"
            className="flex min-h-[40px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
          >
            {t('routeBarOpen')}
          </Link>
        </div>
      </div>
    </>
  )
}
