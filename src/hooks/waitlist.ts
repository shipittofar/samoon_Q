'use client'

/** The waitlist: the branch's list for staff, and the guest's own entries. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { waitlistService, type JoinWaitlist, type WaitlistWalkIn } from '@/services/waitlist.service'
import { useConsoleTenantId } from '@/hooks/console-workspace'

/** Today's list; refetched on waitlist and reservation events (console socket) and each minute. */
export function useBranchWaitlist(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['waitlist', tenantId, branchId],
    queryFn: () => waitlistService.branch(tenantId!, branchId!),
    enabled: !!tenantId && !!branchId,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

export type WaitlistAction =
  | { kind: 'call'; id: string; tableId?: string }
  | { kind: 'seat'; id: string; tableIds: string[] }
  | { kind: 'book'; id: string; tableId: string }
  | { kind: 'remove'; id: string }

/** Every change to the list: the floor, the timeline and the reservation lists follow it. */
export function useWaitlistActions(branchId: string | undefined) {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  const settle = () => {
    qc.invalidateQueries({ queryKey: ['waitlist', tenantId, branchId] })
    qc.invalidateQueries({ queryKey: ['floor-live', tenantId, branchId] })
    qc.invalidateQueries({ queryKey: ['floor-timeline', tenantId, branchId] })
    qc.invalidateQueries({ queryKey: ['admin-reservations'] })
  }
  const add = useMutation({
    mutationFn: (body: WaitlistWalkIn) => waitlistService.addWalkIn(tenantId!, branchId!, body),
    onSettled: settle,
  })
  const act = useMutation({
    mutationFn: (action: WaitlistAction) => {
      switch (action.kind) {
        case 'call': return waitlistService.call(tenantId!, action.id, action.tableId)
        case 'seat': return waitlistService.seat(tenantId!, action.id, action.tableIds)
        case 'book': return waitlistService.book(tenantId!, action.id, action.tableId)
        default: return waitlistService.remove(tenantId!, action.id)
      }
    },
    onSettled: settle,
  })
  return { add, act }
}

export function useMyWaitlist(enabled = true) {
  return useQuery({
    queryKey: ['my-waitlist'],
    queryFn: () => waitlistService.mine(),
    enabled,
  })
}

export function useJoinWaitlist() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: JoinWaitlist) => waitlistService.join(body),
    onSettled: () => qc.invalidateQueries({ queryKey: ['my-waitlist'] }),
  })
}

export function useLeaveWaitlist() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => waitlistService.leave(id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['my-waitlist'] }),
  })
}
