'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { consoleLoyaltyService, loyaltyService } from '@/services/loyalty.service'
import { useConsoleTenantId } from '@/hooks/console-workspace'
import type { LoyaltyProgramInput, RewardInput } from '@/types/loyalty'

// ── Customer ─────────────────────────────────────────────────────────────────

export function useMyClubs(enabled = true) {
  return useQuery({ queryKey: ['loyalty', 'mine'], queryFn: () => loyaltyService.myClubs(), enabled })
}

/** One business's club as the signed-in customer sees it. */
export function useClub(tenantId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['loyalty', 'club', tenantId],
    queryFn: () => loyaltyService.club(tenantId!),
    enabled: enabled && !!tenantId,
  })
}

export function useClubTransactions(tenantId: string | undefined, page = 1, enabled = true) {
  return useQuery({
    queryKey: ['loyalty', 'transactions', tenantId, page],
    queryFn: () => loyaltyService.transactions(tenantId!, page),
    enabled: enabled && !!tenantId,
  })
}

export function useRedeemReward(tenantId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (rewardId: string) => loyaltyService.redeem(tenantId!, rewardId),
    onSettled: () => qc.invalidateQueries({ queryKey: ['loyalty'] }),
  })
}

export function useGiveBackCode() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (redemptionId: string) => loyaltyService.giveBack(redemptionId),
    onSettled: () => qc.invalidateQueries({ queryKey: ['loyalty'] }),
  })
}

// ── Console ──────────────────────────────────────────────────────────────────

export function useLoyaltyProgram() {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['loyalty-console', 'program', tenantId],
    queryFn: () => consoleLoyaltyService.program(tenantId!),
    enabled: !!tenantId,
  })
}

export function useSaveLoyaltyProgram() {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: LoyaltyProgramInput) => consoleLoyaltyService.saveProgram(tenantId!, input),
    onSuccess: (data) => qc.setQueryData(['loyalty-console', 'program', tenantId], data),
    onSettled: () => qc.invalidateQueries({ queryKey: ['loyalty-console'] }),
  })
}

export function useLoyaltyStats() {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['loyalty-console', 'stats', tenantId],
    queryFn: () => consoleLoyaltyService.stats(tenantId!),
    enabled: !!tenantId,
  })
}

export function useClubRewards() {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['loyalty-console', 'rewards', tenantId],
    queryFn: () => consoleLoyaltyService.rewards(tenantId!),
    enabled: !!tenantId,
  })
}

export function useSaveClubReward() {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ input, id }: { input: Partial<RewardInput>; id?: string }) =>
      consoleLoyaltyService.saveReward(tenantId!, input, id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['loyalty-console', 'rewards'] }),
  })
}

export function useDisableClubReward() {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => consoleLoyaltyService.disableReward(tenantId!, id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['loyalty-console', 'rewards'] }),
  })
}

export function useLookupCode() {
  const tenantId = useConsoleTenantId()
  return useMutation({ mutationFn: (code: string) => consoleLoyaltyService.lookupCode(tenantId!, code) })
}

export function useUseCode() {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, branchId }: { id: string; branchId?: string | null }) =>
      consoleLoyaltyService.useCode(tenantId!, id, branchId),
    onSettled: () => qc.invalidateQueries({ queryKey: ['loyalty-console', 'stats'] }),
  })
}

export function useClubMembers(search: string, page = 1) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['loyalty-console', 'members', tenantId, search, page],
    queryFn: () => consoleLoyaltyService.members(tenantId!, { search, page }),
    enabled: !!tenantId,
  })
}

export function useAdjustPoints() {
  const tenantId = useConsoleTenantId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ accountId, points, reason }: { accountId: string; points: number; reason: string }) =>
      consoleLoyaltyService.adjust(tenantId!, accountId, points, reason),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['loyalty-console'] })
      qc.invalidateQueries({ queryKey: ['customer-loyalty'] })
    },
  })
}

/** One customer's points at this business (console customer page). */
export function useCustomerLoyalty(userId: string) {
  const tenantId = useConsoleTenantId()
  return useQuery({
    queryKey: ['customer-loyalty', tenantId, userId],
    queryFn: () => consoleLoyaltyService.member(tenantId!, userId),
    enabled: !!userId && !!tenantId,
  })
}
