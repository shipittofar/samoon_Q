'use client'

import Image from 'next/image'
import { resolveVertical } from '@/verticals'
import { useTypePictures } from '@/hooks/useTypePictures'
import { cn } from '@/utils'

/** Soft colours per type for the built-in drawing. */
const TINTS: Record<string, string> = {
  restaurant: 'from-orange-500/25 via-amber-500/10 to-transparent',
  cafe: 'from-amber-700/30 via-orange-300/10 to-transparent',
  mobile_cafe: 'from-amber-700/30 via-orange-300/10 to-transparent',
  bar: 'from-violet-500/25 via-indigo-500/10 to-transparent',
  food_court: 'from-yellow-500/25 via-orange-500/10 to-transparent',
  food_truck: 'from-red-500/25 via-orange-500/10 to-transparent',
  hotel: 'from-blue-500/25 via-sky-500/10 to-transparent',
  beauty_salon: 'from-pink-500/25 via-fuchsia-500/10 to-transparent',
  clinic: 'from-sky-500/25 via-teal-500/10 to-transparent',
}
const DEFAULT_TINT = 'from-stone-500/20 via-stone-400/10 to-transparent'

/**
 * What a business shows when it has no cover picture: the picture superusers
 * chose for its type, or a drawing of its type (never one fork-and-knife for all).
 */
export function TypePlaceholder({
  businessTypes,
  sizes,
  className,
}: {
  businessTypes: readonly string[] | null | undefined
  sizes?: string
  className?: string
}) {
  const pictures = useTypePictures()
  const vertical = resolveVertical(businessTypes)
  const picture = (businessTypes ?? []).map((t) => pictures[t]).find(Boolean) ?? pictures[vertical.key]
  if (picture) {
    return (
      <Image
        src={picture}
        alt=""
        aria-hidden="true"
        fill
        sizes={sizes}
        className={cn('object-cover', className)}
        data-testid="type-picture"
      />
    )
  }
  return (
    <div
      className={cn(
        'flex h-full w-full items-center justify-center bg-gradient-to-br bg-[var(--bg-secondary)]',
        TINTS[vertical.key] ?? DEFAULT_TINT,
        className,
      )}
      data-testid="type-placeholder"
      data-type={vertical.key}
      aria-hidden="true"
    >
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--card)]/70 text-4xl shadow-sm">
        {vertical.emoji}
      </span>
    </div>
  )
}
