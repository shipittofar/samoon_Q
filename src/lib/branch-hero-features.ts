import type { PublicBranchInfo } from '@/types/marketplace'

/** How many category/amenity chips to show in the hero before “More features”. */
export const BRANCH_HERO_FEATURE_VISIBLE_LIMIT = 8

export type BranchHeroFeatureKind = 'category' | 'amenity'

export interface BranchHeroFeature {
  id: string
  kind: BranchHeroFeatureKind
  name: string
}

type BranchHeroSource = Pick<PublicBranchInfo, 'categories' | 'amenities'>

function uniqueLabels(values: string[] | undefined): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of values ?? []) {
    const name = raw.trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

/**
 * Hero chips: what this Branch *has* (categories + amenities).
 * Checkout, payments, ordering, and reservations are never included.
 */
export function collectBranchHeroFeatures(
  branch: BranchHeroSource,
  /** Amenity values (keys) → names in the page language. */
  amenityName: (value: string) => string = (value) => value,
): BranchHeroFeature[] {
  const features: BranchHeroFeature[] = []

  for (const name of uniqueLabels(branch.categories?.map((c) => c.name))) {
    features.push({ id: `category:${name}`, kind: 'category', name })
  }
  for (const value of uniqueLabels(branch.amenities)) {
    features.push({ id: `amenity:${value}`, kind: 'amenity', name: amenityName(value) })
  }

  return features
}

export function partitionHeroFeatures(
  features: BranchHeroFeature[],
  limit = BRANCH_HERO_FEATURE_VISIBLE_LIMIT,
): { visible: BranchHeroFeature[]; extra: BranchHeroFeature[] } {
  return {
    visible: features.slice(0, limit),
    extra: features.slice(limit),
  }
}
