'use client'

/** The staff's live floor view: each table's state now, and walk-ins. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { floorLiveService, type WalkIn } from '@/services/floor-live.service'
import { tableStatsService } from '@/services/table-stats.service'
import { useConsoleTenantId } from '@/hooks/console-workspace'

/** Refetched on reservation and order events (console socket), and each minute: states follow the clock too. */
export function useFloorLive(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['floor-live', tenantId, branchId],
    queryFn: () => floorLiveService.live(tenantId!, branchId!),
    enabled: !!tenantId && !!branchId,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

/** A local day of the branch, table by table; refetched each minute like the live view. */
export function useFloorTimeline(branchId: string | undefined, date: string | undefined) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['floor-timeline', tenantId, branchId, date ?? 'today'],
    queryFn: () => floorLiveService.timeline(tenantId!, branchId!, date),
    enabled: !!tenantId && !!branchId,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

export function useSeatWalkIn(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: WalkIn) => floorLiveService.walkIn(tenantId!, branchId!, body),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['floor-live', tenantId, branchId] })
      qc.invalidateQueries({ queryKey: ['floor-timeline', tenantId, branchId] })
      qc.invalidateQueries({ queryKey: ['admin-reservations'] })
    },
  })
}

/** How the branch's tables were used over its last ``days``. */
export function useTableStats(branchId: string | undefined, days: number) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['table-stats', tenantId, branchId, days],
    queryFn: () => tableStatsService.stats(tenantId!, branchId!, days),
    enabled: !!tenantId && !!branchId,
    staleTime: 5 * 60_000,
  })
}
