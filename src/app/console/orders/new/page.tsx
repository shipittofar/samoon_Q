'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ArrowLeft } from 'lucide-react'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { TakeOrderPanel } from '@/components/admin/orders/TakeOrderPanel'
import { CodeCheckButton } from '@/components/loyalty/CodeCheck'
import { usePermission } from '@/hooks'
import { useConsoleWorkspace } from '@/hooks/console-workspace'

/** Take an order at the table or the counter (?addTo=<order id> adds to an open one). */
function TakeOrderContent() {
  const t = useTranslations('takeOrder')
  const params = useSearchParams()
  const addToId = params.get('addTo')
  const { activeTenantId, selectedBranchId } = useConsoleWorkspace()
  // The workspace may blank for a moment while it refreshes (live updates after
  // an order): keep the last branch so the cart and confirmation are not lost.
  const [scope, setScope] = useState<{ tenantId: string; branchId: string } | null>(null)
  useEffect(() => {
    if (activeTenantId && selectedBranchId) setScope((prev) =>
      prev?.tenantId === activeTenantId && prev.branchId === selectedBranchId ? prev : { tenantId: activeTenantId, branchId: selectedBranchId })
  }, [activeTenantId, selectedBranchId])
  const canTakePayment = usePermission('payments.process')
  const permission = addToId ? 'orders.edit' : 'orders.create'
  const canUse = usePermission(permission)
  // Once allowed, stay mounted while permissions reload, so the cart is kept.
  const [allowed, setAllowed] = useState(false)
  useEffect(() => { if (canUse) setAllowed(true) }, [canUse])

  if (!allowed) return <PermissionGuard permission={permission} fallback={<AccessDenied />}>{null}</PermissionGuard>

  return (
      <div className="min-h-screen bg-[var(--bg)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
          <div className="flex items-center gap-3">
            <Link href="/console/orders" aria-label={t('backToOrders')} className="text-[var(--fg-subtle)] hover:text-[var(--fg)]">
              <ArrowLeft className="w-5 h-5 rtl:rotate-180" aria-hidden="true" />
            </Link>
            <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--fg)]">{addToId ? t('addTitle') : t('title')}</h1>
            {/* A customer may show a club reward code while ordering. */}
            <CodeCheckButton className="ms-auto" />
          </div>
          {scope ? (
            <TakeOrderPanel
              key={`${scope.branchId}-${addToId ?? 'new'}`}
              tenantId={scope.tenantId}
              branchId={scope.branchId}
              canTakePayment={canTakePayment}
              addTo={addToId ? { orderId: addToId, orderNumber: params.get('number') ?? undefined, table: params.get('table') ?? undefined } : undefined}
            />
          ) : (
            <p className="text-sm text-[var(--fg-muted)]">{t('pickBranch')}</p>
          )}
        </div>
      </div>
  )
}

export default function TakeOrderPage() {
  return (
    <ErrorBoundary feature="TakeOrder">
      <Suspense fallback={null}>
        <TakeOrderContent />
      </Suspense>
    </ErrorBoundary>
  )
}
