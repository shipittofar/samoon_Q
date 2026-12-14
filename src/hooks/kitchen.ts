'use client'

/** The kitchen display: one branch's queue, and the kitchen's two steps. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  kitchenService,
  type KitchenItemStep,
  type KitchenOrderStatus,
  type KitchenQueue,
  type KitchenSettings,
} from '@/services/kitchen.service'

export const kitchenQueueKey = (tenantId: string, branchId: string) => ['kitchen-queue', tenantId, branchId] as const

/**
 * Refetched on every `order.changed` of the console socket (see
 * console-realtime.ts). The interval is a fallback for a dropped socket;
 * 0 turns it off.
 */
export function useKitchenQueue(tenantId: string, branchId: string, refetchMs = 30_000) {
  return useQuery({
    queryKey: kitchenQueueKey(tenantId, branchId),
    queryFn: () => kitchenService.queue(tenantId, branchId),
    enabled: !!tenantId && !!branchId,
    refetchInterval: refetchMs || false,
    refetchOnWindowFocus: true,
  })
}

export function useKitchenStep(tenantId: string, branchId: string) {
  const qc = useQueryClient()
  const key = kitchenQueueKey(tenantId, branchId)
  return useMutation({
    mutationFn: ({ orderId, status }: { orderId: string; status: KitchenOrderStatus }) =>
      kitchenService.step(orderId, status),
    // Move the card at once; the refetch below settles it.
    onMutate: async ({ orderId, status }) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<KitchenQueue>(key)
      if (before) {
        const now = new Date().toISOString()
        qc.setQueryData<KitchenQueue>(key, {
          ...before,
          orders: before.orders.map((o) => o.id !== orderId ? o : {
            ...o,
            status,
            ...(status === 'preparing' ? { preparing_at: now } : {}),
            ...(status === 'ready' ? { ready_since: now } : {}),
          }),
        })
      }
      return { before }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.before) qc.setQueryData(key, ctx.before)
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key })
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
    },
  })
}

/** Start, finish or reset dishes; the answer is the new queue. */
export function useKitchenItemStep(tenantId: string, branchId: string) {
  const qc = useQueryClient()
  const key = kitchenQueueKey(tenantId, branchId)
  return useMutation({
    mutationFn: ({ itemIds, step }: { itemIds: string[]; step: KitchenItemStep }) =>
      kitchenService.itemStep(tenantId, branchId, itemIds, step),
    onSuccess: (queue) => {
      qc.setQueryData<KitchenQueue>(key, queue)
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
    },
    onError: () => {
      qc.invalidateQueries({ queryKey: key })
    },
  })
}

/** Change the branch's kitchen settings (kitchen.manage); the screen follows at once. */
export function useUpdateKitchenSettings(tenantId: string, branchId: string) {
  const qc = useQueryClient()
  const key = kitchenQueueKey(tenantId, branchId)
  return useMutation({
    mutationFn: (patch: Partial<KitchenSettings>) => kitchenService.updateSettings(tenantId, branchId, patch),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: key })
      const before = qc.getQueryData<KitchenQueue>(key)
      if (before?.settings) qc.setQueryData<KitchenQueue>(key, { ...before, settings: { ...before.settings, ...patch } })
      return { before }
    },
    onError: (_err, _patch, ctx) => {
      if (ctx?.before) qc.setQueryData(key, ctx.before)
    },
    // Start times and batches are worked out again on the server.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key })
    },
  })
}
