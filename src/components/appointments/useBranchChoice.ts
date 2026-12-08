'use client'

import { useState } from 'react'
import { useAdminBranches, useConsoleBranchId, useConsoleTenantId } from '@/hooks'

/** The branch a console appointments page works on: the console branch, the
 * only branch, or the one picked. Never silently "the first" of several. */
export function useBranchChoice() {
  const tenantId = useConsoleTenantId() ?? ''
  const currentBranch = useConsoleBranchId()
  const { data: branches = [] } = useAdminBranches(tenantId)
  const [picked, setPicked] = useState('')
  const [onlyBranch] = branches.length === 1 ? branches : []
  const branchId = picked || currentBranch || onlyBranch?.id || ''
  return { tenantId, branches, branchId, setBranchId: setPicked }
}
