'use client'

/** The staff's live floor view: each table's state now, and walk-ins. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { floorLiveService, type WalkIn } from '@/services/floor-live.service'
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

export function useSeatWalkIn(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: WalkIn) => floorLiveService.walkIn(tenantId!, branchId!, body),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['floor-live', tenantId, branchId] })
      qc.invalidateQueries({ queryKey: ['admin-reservations'] })
    },
  })
}
