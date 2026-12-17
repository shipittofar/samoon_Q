'use client'

/**
 * Full-window picture viewer: zoom with the buttons, the mouse wheel, a pinch
 * or a double tap; drag to move around; arrows go to the next picture.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronLeft, ChevronRight, Maximize, X, ZoomIn, ZoomOut } from 'lucide-react'
import { cn } from '@/utils'
import { Modal } from './Modal'

export interface ViewerImage {
  url: string
  alt: string
}

interface View {
  scale: number
  x: number
  y: number
}

interface Point {
  x: number
  y: number
}

const MAX_SCALE = 6
const FIT: View = { scale: 1, x: 0, y: 0 }

/**
 * Zoom to `scale` keeping the picture point under `at` in place. `at`, x and y
 * are measured from the middle of the stage; the result stays inside the stage.
 */
export function zoomAt(view: View, scale: number, at: Point, stage: { width: number; height: number }): View {
  const next = Math.min(MAX_SCALE, Math.max(1, scale))
  const ratio = next / view.scale
  const limitX = ((next - 1) * stage.width) / 2
  const limitY = ((next - 1) * stage.height) / 2
  const clamp = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v)) || 0
  return {
    scale: next,
    x: clamp(at.x - (at.x - view.x) * ratio, limitX),
    y: clamp(at.y - (at.y - view.y) * ratio, limitY),
  }
}

const BUTTON = cn(
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--fg)] transition-colors',
  'hover:bg-[var(--card-hover)] disabled:opacity-40',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
)

export function ImageViewer({
  images, index, open, onIndexChange, onClose,
}: {
  images: ViewerImage[]
  index: number
  open: boolean
  onIndexChange: (index: number) => void
  onClose: () => void
}) {
  const t = useTranslations('imageViewer')
  const image = images[index]
  return (
    <Modal
      open={open && !!image}
      onClose={onClose}
      showClose={false}
      scrollable={false}
      ariaTitle={image?.alt ?? t('title')}
      className="h-[calc(100dvh-2rem)] max-w-none"
    >
      {image && (
        // A fresh stage per picture, so each one starts fitted to the window.
        <Stage key={image.url} images={images} index={index} onIndexChange={onIndexChange} onClose={onClose} />
      )}
    </Modal>
  )
}

function Stage({
  images, index, onIndexChange, onClose,
}: {
  images: ViewerImage[]
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
}) {
  const t = useTranslations('imageViewer')
  const image = images[index]
  const stageRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const [view, setView] = useState<View>(FIT)
  const [dragging, setDragging] = useState(false)

  const size = () => {
    const el = stageRef.current
    return { width: el?.clientWidth ?? 0, height: el?.clientHeight ?? 0 }
  }
  const fromMiddle = (clientX: number, clientY: number): Point => {
    const box = stageRef.current?.getBoundingClientRect()
    return box ? { x: clientX - box.left - box.width / 2, y: clientY - box.top - box.height / 2 } : { x: 0, y: 0 }
  }
  const zoomBy = useCallback(
    (factor: number, at: Point = { x: 0, y: 0 }) => setView((v) => zoomAt(v, v.scale * factor, at, size())),
    [],
  )

  // React's wheel listener is passive: the page behind would zoom or scroll too.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), fromMiddle(e.clientX, e.clientY))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const rtl = document.documentElement.dir === 'rtl'
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (step) {
        const next = index + (rtl ? -step : step)
        if (images[next]) onIndexChange(next)
      } else if (e.key === '+' || e.key === '=') zoomBy(1.5)
      else if (e.key === '-') zoomBy(1 / 1.5)
      else if (e.key === '0') setView(FIT)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [images, index, onIndexChange, zoomBy])

  const onPointerMove = (e: React.PointerEvent) => {
    const before = pointers.current.get(e.pointerId)
    if (!before) return
    const now = { x: e.clientX, y: e.clientY }
    const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1]
    pointers.current.set(e.pointerId, now)
    if (other) {
      const gap = (a: Point) => Math.hypot(a.x - other.x, a.y - other.y) || 1
      zoomBy(gap(now) / gap(before), fromMiddle((now.x + other.x) / 2, (now.y + other.y) / 2))
      return
    }
    setView((v) => zoomAt({ ...v, x: v.x + now.x - before.x, y: v.y + now.y - before.y }, v.scale, { x: 0, y: 0 }, size()))
  }
  const onPointerEnd = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    setDragging(pointers.current.size > 0)
  }

  const zoomed = view.scale > 1
  return (
    <>
      <div className="flex shrink-0 items-center gap-1 border-b border-[var(--border)] px-2 py-1">
        <button type="button" className={BUTTON} onClick={() => zoomBy(1.5)} disabled={view.scale >= MAX_SCALE} aria-label={t('zoomIn')} title={t('zoomIn')}>
          <ZoomIn className="h-5 w-5" aria-hidden="true" />
        </button>
        <button type="button" className={BUTTON} onClick={() => zoomBy(1 / 1.5)} disabled={!zoomed} aria-label={t('zoomOut')} title={t('zoomOut')}>
          <ZoomOut className="h-5 w-5" aria-hidden="true" />
        </button>
        <button type="button" className={BUTTON} onClick={() => setView(FIT)} disabled={!zoomed} aria-label={t('fit')} title={t('fit')}>
          <Maximize className="h-5 w-5" aria-hidden="true" />
        </button>
        <span className="text-sm tabular-nums text-[var(--fg-muted)]" aria-live="polite">
          {t('zoomLevel', { percent: Math.round(view.scale * 100) })}
        </span>
        <span className="min-w-0 flex-1" />
        {images.length > 1 && (
          <>
            <button type="button" className={BUTTON} onClick={() => onIndexChange(index - 1)} disabled={index === 0} aria-label={t('previous')} title={t('previous')}>
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-sm tabular-nums">{t('position', { n: index + 1, total: images.length })}</span>
            <button type="button" className={BUTTON} onClick={() => onIndexChange(index + 1)} disabled={index >= images.length - 1} aria-label={t('next')} title={t('next')}>
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}
        <button type="button" className={BUTTON} onClick={onClose} aria-label={t('close')} title={t('close')}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div
        ref={stageRef}
        data-testid="image-viewer-stage"
        className={cn(
          'relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-[var(--bg-secondary)]',
          zoomed ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in',
        )}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return
          e.currentTarget.setPointerCapture?.(e.pointerId)
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          setDragging(true)
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDoubleClick={(e) => {
          const at = fromMiddle(e.clientX, e.clientY)
          setView((v) => (v.scale > 1 ? FIT : zoomAt(v, 2.5, at, size())))
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.url}
          alt={image.alt}
          draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
          className={cn('h-full w-full object-contain', !dragging && 'transition-transform duration-150 motion-reduce:transition-none')}
        />
      </div>
      <p className="shrink-0 px-3 py-1.5 text-center text-xs text-[var(--fg-muted)]">{t('hint')}</p>
    </>
  )
}
