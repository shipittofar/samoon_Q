'use client'

/**
 * Gentle zoom for the guest's table map: the mouse wheel (or a trackpad
 * pinch) zooms around the pointer, a drag moves a zoomed map, two fingers
 * pinch on a phone, and buttons zoom in, out and back.
 *
 * Kept calm on purpose, so it never fights the page:
 * - zoom stays between 1× and 2.5×, in small steps;
 * - the wheel zooms only once the pointer has rested on the map for a moment,
 *   so scrolling the page past the map still scrolls the page;
 * - at either end of the range the wheel scrolls the page again, except in
 *   the middle of one wheel flick, so the page does not jump mid-gesture;
 * - a drag never picks a table; a plain tap does.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

export const MIN_ZOOM = 1
export const MAX_ZOOM = 2.5
const WHEEL_STEP = 1.12
const BUTTON_STEP = 1.35
/** ms the pointer rests on the map before the wheel zooms instead of scrolling the page. */
const HOVER_INTENT_MS = 350
/** ms after the last zoom step during which the wheel still belongs to the map. */
const GESTURE_MS = 250
const DRAG_THRESHOLD = 6

interface Box { x: number; y: number; width: number; height: number }
interface View { z: number; x: number; y: number }

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z))

function clampView(v: View, box: Box): View {
  const z = clampZoom(v.z)
  const w = box.width / z
  const h = box.height / z
  return {
    z,
    x: Math.min(box.x + box.width - w, Math.max(box.x, v.x)),
    y: Math.min(box.y + box.height - h, Math.max(box.y, v.y)),
  }
}

/** The view after zooming to `z`, keeping the map point under (fx, fy) — fractions of the shown area — where it is. */
function zoomAt(v: View, box: Box, z: number, fx: number, fy: number): View {
  const w = box.width / v.z
  const h = box.height / v.z
  const px = v.x + fx * w
  const py = v.y + fy * h
  const nz = clampZoom(z)
  return clampView({ z: nz, x: px - fx * (box.width / nz), y: py - fy * (box.height / nz) }, box)
}

export function useMapZoom(target: RefObject<HTMLElement | null>, box: Box, resetKey: string) {
  const [view, setView] = useState<View>({ z: 1, x: box.x, y: box.y })
  const viewRef = useRef(view)
  viewRef.current = view
  const boxRef = useRef(box)
  boxRef.current = box

  const enteredAt = useRef(0)
  const lastZoomAt = useRef(0)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const drag = useRef<{ x: number; y: number; moved: boolean; pinch?: number } | null>(null)
  const dragged = useRef(false)

  // Another floor, or a new plan: back to the whole map.
  useEffect(() => {
    setView({ z: 1, x: box.x, y: box.y })
  }, [resetKey, box.x, box.y, box.width, box.height])

  const set = useCallback((next: View) => setView(clampView(next, boxRef.current)), [])

  // The wheel needs a non-passive listener to keep the page still while zooming.
  useEffect(() => {
    const el = target.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const now = performance.now()
      const inGesture = now - lastZoomAt.current < GESTURE_MS
      if (!inGesture && now - enteredAt.current < HOVER_INTENT_MS) return
      const v = viewRef.current
      const zoomIn = e.deltaY < 0
      const atEnd = zoomIn ? v.z >= MAX_ZOOM : v.z <= MIN_ZOOM
      if (atEnd && !inGesture) return
      e.preventDefault()
      if (atEnd) return
      lastZoomAt.current = now
      const rect = el.getBoundingClientRect()
      const fx = (e.clientX - rect.left) / rect.width
      const fy = (e.clientY - rect.top) / rect.height
      // A trackpad sends many small deltas; a wheel notch sends ~100.
      const steps = Math.min(1, Math.abs(e.deltaY) / 100)
      const factor = Math.pow(WHEEL_STEP, Math.max(0.25, steps))
      setView(zoomAt(v, boxRef.current, zoomIn ? v.z * factor : v.z / factor, fx, fy))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [target, resetKey])

  const fraction = (x: number, y: number) => {
    const rect = target.current?.getBoundingClientRect()
    return rect ? { fx: (x - rect.left) / rect.width, fy: (y - rect.top) / rect.height, rect } : null
  }

  const handlers = {
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') enteredAt.current = performance.now()
    },
    onPointerDown: (e: React.PointerEvent) => {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      dragged.current = false
      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()]
        drag.current = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) }
      } else {
        drag.current = { x: e.clientX, y: e.clientY, moved: false }
      }
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!pointers.current.has(e.pointerId) || !drag.current) return
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const v = viewRef.current
      const b = boxRef.current
      if (pointers.current.size === 2 && drag.current.pinch) {
        const [p1, p2] = [...pointers.current.values()]
        const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y)
        const mid = fraction((p1.x + p2.x) / 2, (p1.y + p2.y) / 2)
        if (mid && dist > 0) {
          setView(zoomAt(v, b, v.z * (dist / drag.current.pinch), mid.fx, mid.fy))
          drag.current.pinch = dist
        }
        dragged.current = true
        return
      }
      const dx = e.clientX - drag.current.x
      const dy = e.clientY - drag.current.y
      if (!drag.current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      if (v.z <= MIN_ZOOM) return
      drag.current = { x: e.clientX, y: e.clientY, moved: true }
      dragged.current = true
      const rect = target.current?.getBoundingClientRect()
      if (!rect) return
      set({ z: v.z, x: v.x - (dx / rect.width) * (b.width / v.z), y: v.y - (dy / rect.height) * (b.height / v.z) })
    },
    onPointerUp: (e: React.PointerEvent) => {
      pointers.current.delete(e.pointerId)
      if (pointers.current.size === 0) drag.current = null
    },
    onPointerCancel: (e: React.PointerEvent) => {
      pointers.current.delete(e.pointerId)
      if (pointers.current.size === 0) drag.current = null
    },
    /** A drag or pinch ends without picking the table under the finger. */
    onClickCapture: (e: React.MouseEvent) => {
      if (dragged.current) {
        e.stopPropagation()
        e.preventDefault()
        dragged.current = false
      }
    },
  }

  const w = box.width / view.z
  const h = box.height / view.z
  return {
    zoom: view.z,
    viewBox: `${view.x} ${view.y} ${w} ${h}`,
    handlers,
    zoomIn: () => setView(zoomAt(viewRef.current, boxRef.current, viewRef.current.z * BUTTON_STEP, 0.5, 0.5)),
    zoomOut: () => setView(zoomAt(viewRef.current, boxRef.current, viewRef.current.z / BUTTON_STEP, 0.5, 0.5)),
    reset: () => setView({ z: 1, x: boxRef.current.x, y: boxRef.current.y }),
    canZoomIn: view.z < MAX_ZOOM - 0.01,
    canZoomOut: view.z > MIN_ZOOM + 0.01,
  }
}
