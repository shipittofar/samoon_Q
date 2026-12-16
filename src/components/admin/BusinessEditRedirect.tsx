'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { useConsoleTenantId } from '@/hooks/console-workspace'

function Go({ tab }: { tab?: string }) {
  const router = useRouter()
  const tenantId = useConsoleTenantId()
  useEffect(() => {
    if (tenantId) router.replace(`/console/tenants/${tenantId}/edit${tab ? `?tab=${tab}` : ''}`)
  }, [router, tenantId, tab])
  return null
}

/** Old settings addresses: everything there is edited on the business edit page now. */
export function BusinessEditRedirect({ tab }: { tab?: string }) {
  return (
    <PermissionGuard permission="tenant.manage" fallback={<AccessDenied />}>
      <Go tab={tab} />
    </PermissionGuard>
  )
}
