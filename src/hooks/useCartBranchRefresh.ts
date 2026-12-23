'use client'

import { useEffect } from 'react'
import { usePublicBranch } from '@/hooks'
import { useCartStore } from '@/stores'

/** Keeps a filled cart's payment methods, tax and service charge as the business has them now. */
export function useCartBranchRefresh() {
  const filled = useCartStore((s) => s.items.length > 0)
  const tenantId = useCartStore((s) => s.ownership?.tenantId ?? '')
  const branchId = useCartStore((s) => s.ownership?.branchId ?? '')
  const refreshBranch = useCartStore((s) => s.refreshBranch)
  const { data: branch } = usePublicBranch(filled ? tenantId : '', filled ? branchId : '')

  useEffect(() => {
    if (branch?.id) refreshBranch(branch.id, { checkout: branch.checkout, currency: branch.currency })
  }, [branch, refreshBranch])
}
