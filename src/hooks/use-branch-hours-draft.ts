'use client'

import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAdminBranches } from '@/hooks'
import { sameHours, savedHours, wrongDays } from '@/lib/branch-hours-form'
import { synchronizeBranchMutation } from '@/lib/entity-sync'
import { branchManagementService } from '@/services/branch.service'
import type { Branch, BranchBusinessHours } from '@/types/branch'

export interface BranchHoursRow {
  branch: Branch
  hours: BranchBusinessHours[]
  changed: boolean
}

/**
 * Unsaved opening hours of all branches of one business. The business may not
 * be the one selected in the console, so its id is passed along explicitly.
 */
export function useBranchHoursDraft(tenantId: string) {
  const qc = useQueryClient()
  const { data, isLoading, isError, refetch } = useAdminBranches(tenantId)
  const [drafts, setDrafts] = useState<Record<string, BranchBusinessHours[]>>({})

  const rows = useMemo<BranchHoursRow[]>(
    () =>
      (data ?? []).map((branch) => {
        const saved = savedHours(branch)
        const hours = drafts[branch.id] ?? saved
        return { branch, hours, changed: !sameHours(hours, saved) }
      }),
    [data, drafts],
  )
  const changed = rows.filter((row) => row.changed)

  return {
    rows,
    isLoading,
    isError,
    refetch,
    dirty: changed.length > 0,
    /** First changed branch with a day that opens after it closes. */
    invalidBranchId: changed.find((row) => wrongDays(row.hours).length > 0)?.branch.id ?? null,
    setHours: (branchId: string, hours: BranchBusinessHours[]) =>
      setDrafts((prev) => ({ ...prev, [branchId]: hours })),
    copyToAll: (hours: BranchBusinessHours[]) =>
      setDrafts(Object.fromEntries(rows.map((row) => [row.branch.id, hours.map((h) => ({ ...h }))]))),
    discard: () => setDrafts({}),
    /** Saves branch by branch; what was saved stays saved if a later one fails. */
    async save() {
      for (const { branch, hours } of changed) {
        const updated = await branchManagementService.updateBranch(branch.id, tenantId, { businessHours: hours })
        qc.setQueryData<Branch[]>(['admin-branches', tenantId], (list) =>
          list?.map((b) => (b.id === branch.id ? { ...b, businessHours: hours } : b)),
        )
        setDrafts(({ [branch.id]: _saved, ...rest }) => rest)
        synchronizeBranchMutation(qc, tenantId, updated)
      }
    },
  }
}

export type BranchHoursDraft = ReturnType<typeof useBranchHoursDraft>
