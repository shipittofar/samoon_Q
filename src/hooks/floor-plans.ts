'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { consoleFloorPlanService, floorPlanService } from '@/services/floor-plan.service'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import type { FloorPlanSave } from '@/types/floor-plan'

const KEY = 'floor-plans'

/** The plan guests see; with `guests`, the tables that suit the party (best first). */
export function usePublicFloorPlan(branchId: string | undefined, guests?: number) {
  return useQuery({
    queryKey: [KEY, 'public', branchId, guests ?? null],
    queryFn: () => floorPlanService.publicPlan(branchId!, guests),
    enabled: !!branchId,
    staleTime: 60_000,
  })
}

/** Every branch's layout summary (e.g. where to copy a layout). */
export function useFloorPlanBranches() {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: [KEY, 'branches', tenantId],
    queryFn: () => consoleFloorPlanService.branches(tenantId!),
    enabled: !!tenantId,
  })
}

export function useConsoleFloorPlan(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: [KEY, 'console', tenantId, branchId],
    queryFn: () => consoleFloorPlanService.layout(tenantId!, branchId!),
    enabled: !!tenantId && !!branchId,
    // An editor open in two tabs must not silently refetch over unsaved work.
    refetchOnWindowFocus: false,
  })
}

export function useSaveFloorPlan(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: FloorPlanSave) => consoleFloorPlanService.save(tenantId!, branchId!, body),
    onSuccess: (plan) => {
      qc.setQueryData([KEY, 'console', tenantId, branchId], plan)
      qc.invalidateQueries({ queryKey: [KEY, 'branches'] })
      qc.invalidateQueries({ queryKey: [KEY, 'public', branchId] })
    },
  })
}

export function useCopyFloorPlan(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ targetIds, replace = false }: { targetIds: string[]; replace?: boolean }) =>
      consoleFloorPlanService.copy(tenantId!, branchId!, targetIds, replace),
    onSuccess: () => qc.invalidateQueries({ queryKey: [KEY] }),
  })
}
