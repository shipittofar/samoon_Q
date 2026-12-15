'use client'

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { menuCategorySectionId, resolveActiveMenuCategory } from '@/lib/menu-category-sections'

/** The site header is a fixed h-16 bar. */
const HEADER_HEIGHT = 64
/** Space left between the bar and a section heading after a jump. */
const JUMP_GAP = 12
/** Scroll distance before the phone header reacts, so a resting thumb does not flicker it. */
const DIRECTION_THRESHOLD = 8
/** A jump is over once the page has been still this long (Safari has no `scrollend`). */
const JUMP_IDLE_MS = 250

const isPhone = () => window.matchMedia('(max-width: 767px)').matches

/**
 * Scroll state of the menu page: which category is being read, and whether the
 * site header is tucked away (phones only, while scrolling down).
 */
export function useMenuScroll({
  sectionIds,
  toolbarRef,
  reduceMotion,
}: {
  /** Sections on the page, in order. Empty when the list is not grouped. */
  sectionIds: string[]
  toolbarRef: RefObject<HTMLElement | null>
  reduceMotion: boolean
}) {
  const [activeId, setActiveId] = useState('')
  const [tucked, setTucked] = useState(false)
  const tuckedRef = useRef(false)
  const jumpTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdJumpRef = useRef<() => void>(() => {})
  const sectionKey = sectionIds.join('|')

  const tuck = useCallback((value: boolean) => {
    tuckedRef.current = value
    setTucked(value)
  }, [])

  const barBottom = useCallback((headerVisible: boolean) => {
    const toolbar = toolbarRef.current?.getBoundingClientRect().height ?? 0
    return toolbar + (headerVisible ? HEADER_HEIGHT : 0)
  }, [toolbarRef])

  useEffect(() => {
    const ids = sectionKey ? sectionKey.split('|') : []
    let frame = 0
    let lastY = window.scrollY

    const update = () => {
      frame = 0
      const y = window.scrollY
      const jumping = jumpTimer.current !== null

      if (!isPhone() || y <= HEADER_HEIGHT) {
        if (tuckedRef.current && !jumping) tuck(false)
        lastY = y
      } else if (Math.abs(y - lastY) >= DIRECTION_THRESHOLD) {
        if (!jumping && tuckedRef.current !== y > lastY) tuck(y > lastY)
        lastY = y
      }

      // During a jump the tapped category stays lit instead of running through
      // every section on the way.
      if (jumping) return
      if (y < DIRECTION_THRESHOLD) {
        setActiveId('')
        return
      }
      const tops = new Map<string, number>()
      for (const id of ids) {
        const key = menuCategorySectionId(id)
        const node = document.getElementById(key)
        if (node) tops.set(key, node.getBoundingClientRect().top)
      }
      setActiveId(resolveActiveMenuCategory(ids, tops, barBottom(!tuckedRef.current) + JUMP_GAP + 4))
    }

    const onScroll = () => {
      if (jumpTimer.current) holdJumpRef.current()
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [sectionKey, barBottom, tuck])

  const endJump = useCallback(() => {
    if (jumpTimer.current) clearTimeout(jumpTimer.current)
    jumpTimer.current = null
  }, [])

  const holdJump = useCallback(() => {
    if (jumpTimer.current) clearTimeout(jumpTimer.current)
    jumpTimer.current = setTimeout(endJump, JUMP_IDLE_MS)
  }, [endJump])
  holdJumpRef.current = holdJump

  // The reader taking over ends a jump at once.
  useEffect(() => {
    window.addEventListener('wheel', endJump, { passive: true })
    window.addEventListener('touchstart', endJump, { passive: true })
    return () => {
      window.removeEventListener('wheel', endJump)
      window.removeEventListener('touchstart', endJump)
      endJump()
    }
  }, [endJump])

  /** Scrolls to a category section; `''` is the top of the menu. */
  const jumpTo = useCallback((id: string) => {
    const node = id ? document.getElementById(menuCategorySectionId(id)) : null
    if (id && !node) return
    const tuckHeader = !!node && isPhone()
    const top = node
      ? node.getBoundingClientRect().top + window.scrollY - barBottom(!tuckHeader) - JUMP_GAP
      : 0
    setActiveId(id)
    tuck(tuckHeader)
    holdJump()
    window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' })
  }, [barBottom, holdJump, reduceMotion, tuck])

  return { activeId, tucked, jumpTo }
}
