'use client'

import { useEffect, useId, useRef, type ElementType, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/utils'

const OPEN_MS = 200

/** One drop-down of the console side menu. The menu keeps at most one open. */
export function SidebarGroup({ label, icon: Icon, open, hasActive, onToggle, badge, children }: {
  label: string
  icon: ElementType
  open: boolean
  /** The current page is inside: the header stays marked while closed. */
  hasActive: boolean
  onToggle: () => void
  /** Shown on the header only while closed, so a waiting count is never hidden. */
  badge?: ReactNode
  children: ReactNode
}) {
  const panelId = useId()
  const headerRef = useRef<HTMLButtonElement>(null)
  const clicked = useRef(false)

  // A longer group closing above can push this one out of view.
  useEffect(() => {
    if (!open || !clicked.current) return
    clicked.current = false
    const timer = setTimeout(() => headerRef.current?.scrollIntoView({ block: 'nearest' }), OPEN_MS + 20)
    return () => clearTimeout(timer)
  }, [open])

  return (
    <div className="px-2 mb-1">
      <button
        ref={headerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          clicked.current = true
          onToggle()
        }}
        className={cn(
          'flex w-full scroll-mt-32 items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-semibold min-h-[44px] transition-colors hover:bg-[var(--card-hover)]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]',
          hasActive && !open ? 'text-[var(--accent-text)]' : 'text-[var(--fg)]',
        )}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">{label}</span>
        {!open && badge}
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      <div
        id={panelId}
        inert={!open}
        className={cn(
          'grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="ms-5 space-y-0.5 border-s border-[var(--border)] ps-1.5 pt-0.5 pb-1">{children}</div>
        </div>
      </div>
    </div>
  )
}
