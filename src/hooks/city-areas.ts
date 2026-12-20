'use client'

/**
 * City borders — a branch's service area unless the owner edits it.
 * Branches carry `cityAreaId`; the borders come from one cached request.
 */
import { useQuery } from '@tanstack/react-query'
import { cityBoundaryService } from '@/services/city-boundary.service'
import type { GeoPoint } from '@/types/branch'
import type { DiscoverItem } from '@/lib/discover-adapter'

/** Borders hardly ever change. */
const BORDER_STALE_MS = 24 * 60 * 60 * 1000

/** Border points by id for these ids (missing = not known yet). */
export function useCityAreas(ids: readonly (number | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id): id is number => typeof id === 'number' && id > 0))].sort((a, b) => a - b)
  return useQuery({
    queryKey: ['city-areas', wanted.join(',')],
    queryFn: async () => {
      const rows = await cityBoundaryService.areas(wanted)
      return new Map<number, GeoPoint[]>(rows.map((r) => [r.id, r.points]))
    },
    enabled: wanted.length > 0,
    staleTime: BORDER_STALE_MS,
    gcTime: BORDER_STALE_MS,
  })
}

/** Discover rows with each branch's city border filled in; unchanged if the borders can't be fetched. */
export async function attachCityAreas(items: DiscoverItem[]): Promise<DiscoverItem[]> {
  const ids = items.flatMap((i) => i.branches.map((b) => b.cityAreaId)).filter((id): id is number => typeof id === 'number' && id > 0)
  if (!ids.length) return items
  let borders: Map<number, GeoPoint[]>
  try {
    borders = new Map((await cityBoundaryService.areas(ids)).map((r) => [r.id, r.points]))
  } catch {
    return items
  }
  return items.map((item) => ({
    ...item,
    branches: item.branches.map((b) => (b.cityAreaId && borders.has(b.cityAreaId) ? { ...b, cityArea: borders.get(b.cityAreaId) } : b)),
  }))
}
