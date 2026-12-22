/**
 * How sharp a hero picture will look, and how much of it is cut off, in the
 * frame it has to fill (object-cover). Used by the platform homepage editor to
 * tell the superuser before saving, not after a visitor sees a blurry page.
 */
export type HeroFrame = 'mobile' | 'desktop'

export interface HeroFrameSpec {
  /** Size to ask for. */
  recommended: { width: number; height: number }
  /** Real pixels the screen needs to fill the frame without stretching. */
  needed: { width: number; height: number }
  /** CSS size of the preview screen. */
  screen: { width: number; height: number }
}

export const HERO_FRAMES: Record<HeroFrame, HeroFrameSpec> = {
  mobile: {
    recommended: { width: 1080, height: 2340 },
    // A 390×844 phone at 2 real pixels per CSS pixel.
    needed: { width: 780, height: 1688 },
    screen: { width: 390, height: 844 },
  },
  desktop: {
    recommended: { width: 2560, height: 1440 },
    needed: { width: 1920, height: 1080 },
    screen: { width: 1440, height: 810 },
  },
}

/** Longest side the server must keep for the recommended sizes to survive. */
export const HERO_LONGEST_SIDE = 2560

export type HeroImageQuality = 'good' | 'fair' | 'poor'

export interface HeroImageCheck {
  quality: HeroImageQuality
  /** Share of the picture outside the frame, 0–100. */
  hiddenPercent: number
  hiddenSide: 'sides' | 'topBottom' | null
}

/** Up to this much enlargement is barely visible. */
const FAIR_STRETCH = 1.25

export function checkHeroImage(width: number, height: number, frame: HeroFrame): HeroImageCheck | null {
  if (!(width > 0) || !(height > 0)) return null
  const { needed } = HERO_FRAMES[frame]
  const stretch = Math.max(needed.width / width, needed.height / height)
  const ratio = width / height / (needed.width / needed.height)
  const hiddenPercent = Math.round((1 - Math.min(ratio, 1 / ratio)) * 100)
  return {
    quality: stretch <= 1 ? 'good' : stretch <= FAIR_STRETCH ? 'fair' : 'poor',
    hiddenPercent,
    hiddenSide: hiddenPercent === 0 ? null : ratio > 1 ? 'sides' : 'topBottom',
  }
}
