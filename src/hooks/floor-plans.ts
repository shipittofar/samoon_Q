'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { consoleFloorPlanService, floorPlanService } from '@/services/floor-plan.service'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import type { FloorPlanSave, TableQrCode } from '@/types/floor-plan'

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
      qc.invalidateQueries({ queryKey: [KEY, 'qr', tenantId, branchId] })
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

/** The branch's tables with their printed QR codes (saved layout only). */
export function useTableQrCodes(branchId: string | undefined, enabled = true) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: [KEY, 'qr', tenantId, branchId],
    queryFn: () => consoleFloorPlanService.qrCodes(tenantId!, branchId!),
    enabled: enabled && !!tenantId && !!branchId,
  })
}

export function useRegenerateTableQr(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (tableId: string) => consoleFloorPlanService.regenerateQr(tenantId!, branchId!, tableId),
    onSuccess: (row) => {
      qc.setQueryData<TableQrCode[]>([KEY, 'qr', tenantId, branchId], (rows) =>
        rows?.map((r) => (r.table_id === row.table_id ? row : r)))
    },
  })
}

/** The table a guest scanned. */
export function usePublicFloorTable(tableId: string | null) {
  return useQuery({
    queryKey: [KEY, 'table', tableId],
    queryFn: () => floorPlanService.table(tableId!),
    enabled: !!tableId,
    retry: false,
    // The table page shows "invalid table" itself.
    meta: { silent: true },
  })
}
