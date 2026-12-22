'use client'

import { HeroBackground } from '@/components/home/HeroBackground'
import { PLATFORM_HERO_OVERLAY } from '@/components/home/PlatformHeroOverlay'
import { usePlatformHomepageHero } from '@/hooks'
import {
  heroSlideshowIntervalMs,
  heroSlideshowTransitionMs,
  resolveHeroBackgroundImages,
} from '@/lib/hero-background'

export function PlatformHeroBackground() {
  const { data } = usePlatformHomepageHero()
  const images = resolveHeroBackgroundImages(data)

  // On phones the hero text is taller than the screen. The picture stays one
  // screen tall and sticks while the text scrolls, so it is never blown up to
  // the full text height (which cut its sides off). The section must use
  // overflow-clip: overflow-hidden would stop sticky from working.
  return (
    <div className="absolute inset-0 z-0">
      <div className="sticky top-0 h-screen">
        <HeroBackground
          images={images}
          intervalMs={heroSlideshowIntervalMs(data)}
          transitionMs={heroSlideshowTransitionMs(data)}
          overlay={PLATFORM_HERO_OVERLAY}
          sizes="max(100vw, 178vh)"
          mobileSizes="max(100vw, 57vh)"
        />
      </div>
    </div>
  )
}
