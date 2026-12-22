import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocale } from 'next-intl'
import { amenitiesService, amenityName, mockAmenities, type Amenity } from '@/services/amenities.service'

export const AMENITIES_KEY = ['amenities'] as const
const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'

/**
 * Branch amenities named in the page language: for `businessTypes` when
 * given (what an owner may pick), else every active one (for showing names).
 */
export function useAmenities(businessTypes?: readonly string[], { includeInactive = false } = {}): Amenity[] {
  const locale = useLocale()
  const types = [...(businessTypes ?? [])].filter(Boolean).sort()
  const { data } = useQuery({
    queryKey: [...AMENITIES_KEY, locale, types.join(','), includeInactive],
    queryFn: () => amenitiesService.list(types, locale, includeInactive),
    staleTime: 60 * 60 * 1000,
    retry: false,
    ...(USE_MOCK ? { initialData: () => mockAmenities(types, locale) } : {}),
  })
  return data ?? []
}

/** `(value) => name` for stored amenity values; unknown values show as written. */
export function useAmenityName(): (value: string) => string {
  // Turned-off amenities too: branches that picked one still show it.
  const catalog = useAmenities(undefined, { includeInactive: true })
  return useCallback((value: string) => amenityName(catalog, value), [catalog])
}
