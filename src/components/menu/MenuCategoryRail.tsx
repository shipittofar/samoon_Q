'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight, LayoutGrid, Utensils } from 'lucide-react'
import { cn } from '@/utils'

export interface MenuRailCategory {
  /** `''` is the whole menu. */
  id: string
  name: string
  image?: string
  /** Emoji chosen by the business; used when there is no picture. */
  icon?: string
}

interface MenuCategoryRailProps {
  categories: MenuRailCategory[]
  activeId: string
  onSelect: (id: string) => void
  ariaLabel: string
  reduceMotion: boolean
}

const FADE = '28px'

function CategoryPicture({ category }: { category: MenuRailCategory }) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      aria-hidden="true"
      className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--card-hover)] text-[var(--fg-muted)]"
    >
      {category.image && !failed ? (
        <Image
          src={category.image}
          alt=""
          fill
          sizes="36px"
          className="object-cover"
          onError={() => setFailed(true)}
        />
      ) : category.id === '' ? (
        <LayoutGrid className="h-4 w-4" />
      ) : category.icon ? (
        <span className="text-lg leading-none">{category.icon}</span>
      ) : (
        <Utensils className="h-4 w-4" />
      )}
    </span>
  )
}

/** Horizontal category picker: one pill slides to the category being read. */
export function MenuCategoryRail({
  categories,
  activeId,
  onSelect,
  ariaLabel,
  reduceMotion,
}: MenuCategoryRailProps) {
  const railRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [pill, setPill] = useState<{ x: number; width: number } | null>(null)
  const [more, setMore] = useState({ left: false, right: false })
  const categoryKey = categories.map((c) => `${c.id}:${c.name}`).join('|')

  const measureEdges = useCallback(() => {
    const rail = railRef.current
    if (!rail) return
    const hidden = rail.scrollWidth - rail.clientWidth
    const fromStart = Math.abs(rail.scrollLeft)
    const before = fromStart > 2
    const after = hidden - fromStart > 2
    const rtl = getComputedStyle(rail).direction === 'rtl'
    const next = rtl ? { left: after, right: before } : { left: before, right: after }
    setMore((prev) => (prev.left === next.left && prev.right === next.right ? prev : next))
  }, [])

  const measurePill = useCallback(() => {
    const button = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    setPill(button ? { x: button.offsetLeft, width: button.offsetWidth } : null)
  }, [])

  // Scroll the rail itself: scrollIntoView would also stop the page's own scroll.
  const centerActive = useCallback((behavior: ScrollBehavior) => {
    const rail = railRef.current
    const button = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!rail || !button) return
    const railBox = rail.getBoundingClientRect()
    const box = button.getBoundingClientRect()
    const delta = box.left + box.width / 2 - (railBox.left + railBox.width / 2)
    rail.scrollTo?.({ left: rail.scrollLeft + delta, behavior })
  }, [])

  useLayoutEffect(() => {
    measurePill()
    measureEdges()
  }, [activeId, categoryKey, measurePill, measureEdges])

  // Glide only when the reader moves to another category, not while loading.
  const centeredId = useRef<string | null>(null)
  useEffect(() => {
    const glide = centeredId.current !== null && centeredId.current !== activeId && !reduceMotion
    centeredId.current = activeId
    centerActive(glide ? 'smooth' : 'auto')
  }, [activeId, categoryKey, reduceMotion, centerActive])

  // Fonts, language and screen size all change the pill widths.
  useEffect(() => {
    const rail = railRef.current
    const list = listRef.current
    if (!rail || !list) return
    const observer = new ResizeObserver(() => {
      measurePill()
      centerActive('auto')
      measureEdges()
    })
    observer.observe(rail)
    observer.observe(list)
    return () => observer.disconnect()
  }, [measurePill, measureEdges, centerActive])

  const page = (side: 'left' | 'right') => {
    const rail = railRef.current
    if (!rail) return
    const distance = rail.clientWidth * 0.7
    rail.scrollBy({
      left: side === 'left' ? -distance : distance,
      behavior: reduceMotion ? 'auto' : 'smooth',
    })
  }

  const mask = more.left || more.right
    ? `linear-gradient(to right, ${more.left ? `transparent, #000 ${FADE}` : '#000'}, ${more.right ? `#000 calc(100% - ${FADE}), transparent` : '#000'})`
    : undefined

  return (
    <nav aria-label={ariaLabel} className="relative min-w-0 flex-1">
      <div
        ref={railRef}
        onScroll={measureEdges}
        className="scrollbar-hide overflow-x-auto overscroll-x-contain"
        style={{ maskImage: mask, WebkitMaskImage: mask }}
      >
        <ul ref={listRef} className="relative flex w-max gap-1">
          {pill && (
            <li
              aria-hidden="true"
              role="presentation"
              className="pointer-events-none absolute top-0 h-11 rounded-full bg-[var(--accent)] transition-[transform,width] duration-300 ease-out motion-reduce:transition-none"
              style={{ left: 0, width: pill.width, transform: `translateX(${pill.x}px)` }}
            />
          )}
          {categories.map((category) => {
            const active = category.id === activeId
            return (
              <li key={category.id || 'all'} className="shrink-0">
                <button
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => onSelect(category.id)}
                  className={cn(
                    'relative flex h-11 items-center gap-2 rounded-full py-1 ps-1 pe-4 text-sm font-medium whitespace-nowrap',
                    'transition-colors duration-200',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]',
                    active
                      ? 'text-[var(--accent-fg)]'
                      : 'text-[var(--fg-muted)] hover:bg-[var(--card-hover)] hover:text-[var(--fg)]',
                  )}
                >
                  <CategoryPicture category={category} />
                  {category.name}
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {/* Mouse users cannot swipe the rail. Touch and keyboard do not need these. */}
      {(['left', 'right'] as const).map((side) =>
        more[side] ? (
          <button
            key={side}
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => page(side)}
            className="absolute top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--fg)] shadow-sm hover:bg-[var(--card-hover)] md:flex"
            // Physical sides on purpose: the arrow points where the rail moves.
            style={{ [side]: 0 }}
          >
            {side === 'left'
              ? <ChevronLeft className="h-4 w-4" style={{ scale: '1 1' }} />
              : <ChevronRight className="h-4 w-4" style={{ scale: '1 1' }} />}
          </button>
        ) : null,
      )}
    </nav>
  )
}
