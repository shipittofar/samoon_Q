'use client'

/** The live operations board of one branch. */
import { useQuery } from '@tanstack/react-query'
import { operationsBoardService } from '@/services/operations-board.service'

export const operationsBoardKey = (tenantId: string, branchId: string) => ['operations-board', tenantId, branchId] as const

/**
 * Refetched on every order, reservation and waitlist event of the console
 * socket (see console-realtime.ts). The interval is a fallback for a dropped
 * socket and keeps the "late" flags current; 0 turns it off.
 */
export function useOperationsBoard(tenantId: string, branchId: string, refetchMs = 60_000) {
  return useQuery({
    queryKey: operationsBoardKey(tenantId, branchId),
    queryFn: () => operationsBoardService.get(tenantId, branchId),
    enabled: !!tenantId && !!branchId,
    refetchInterval: refetchMs || false,
    refetchOnWindowFocus: true,
  })
}
