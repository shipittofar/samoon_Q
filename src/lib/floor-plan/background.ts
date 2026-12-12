/** Placing a floor's picture (see FloorBackground): sizes are centimetres. */
import type { FloorBackground, PlanFloor } from '@/types/floor-plan'

export const BACKGROUND_OPACITY = { min: 5, max: 100, initial: 40 } as const

type Box = Pick<FloorBackground, 'x' | 'y' | 'width' | 'height'>

/** The largest box of the picture's shape (width / height) that fits the floor, centred. */
export function fitToFloor(floor: Pick<PlanFloor, 'width_cm' | 'height_cm'>, aspect: number): Box {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : floor.width_cm / floor.height_cm
  let width = floor.width_cm
  let height = Math.round(width / ratio)
  if (height > floor.height_cm) {
    height = floor.height_cm
    width = Math.round(height * ratio)
  }
  return {
    x: Math.round((floor.width_cm - width) / 2),
    y: Math.round((floor.height_cm - height) / 2),
    width: Math.max(10, width),
    height: Math.max(10, height),
  }
}

/** A new width or height; the other follows, so the picture keeps its shape. */
export function resizeKeepingShape(bg: Box, size: { width: number } | { height: number }): Box {
  const ratio = bg.width / bg.height
  if ('width' in size) return { x: bg.x, y: bg.y, width: size.width, height: Math.max(10, Math.round(size.width / ratio)) }
  return { x: bg.x, y: bg.y, width: Math.max(10, Math.round(size.height * ratio)), height: size.height }
}

/** The picture's own width / height, once it has loaded (NaN when it can't, or takes too long). */
export function imageAspect(url: string, timeoutMs = 8000): Promise<number> {
  return new Promise((resolve) => {
    const img = new Image()
    const done = (aspect: number) => {
      clearTimeout(timer)
      img.onload = img.onerror = null
      resolve(aspect)
    }
    const timer = setTimeout(() => done(Number.NaN), timeoutMs)
    img.onload = () => done(img.naturalHeight ? img.naturalWidth / img.naturalHeight : Number.NaN)
    img.onerror = () => done(Number.NaN)
    img.src = url
  })
}
