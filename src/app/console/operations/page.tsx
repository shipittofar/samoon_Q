'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { ChefHat, RefreshCw } from 'lucide-react'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { LiveOperationsBoard } from '@/components/admin/LiveOperationsBoard'
import { RealtimeConnectionStatus } from '@/components/admin/RealtimeDashboardWidgets'
import {
  usePermission,
  useSelectedBranch,
  useBranchState,
  useIsBranchReady,
  useConsoleTenantId,
} from '@/hooks'
import { operationsBoardKey } from '@/hooks/operations-board'

/**
 * Live operations for the branch picked in the console bar (the console
 * socket, and so the live updates, are per branch). The board reads the
 * real orders and reservations; see LiveOperationsBoard.
 */
function OperationsContent() {
  const t = useTranslations('console')
  const to = useTranslations('operations')
  const qc = useQueryClient()
  const selectedBranch = useSelectedBranch()
  const branchState = useBranchState()
  const branchId = useIsBranchReady() ? selectedBranch?.id ?? '' : ''
  const tenantId = useConsoleTenantId() ?? ''
  const canKitchen = usePermission('kitchen.view')

  const refresh = () => {
    if (tenantId && branchId) qc.invalidateQueries({ queryKey: operationsBoardKey(tenantId, branchId) })
  }

  return (
    <div className="min-h-screen bg-[var(--card-hover)]">
      <div className="sticky top-0 z-10 border-b bg-[var(--card)]">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold">
              {t('operationsDashboardTitle')}
              {selectedBranch && branchId ? (
                <span className="ms-2 text-sm font-normal text-[var(--fg-muted)]">{selectedBranch.name}</span>
              ) : null}
            </h1>
            <RealtimeConnectionStatus />
          </div>
          <div className="flex items-center gap-2">
            {canKitchen && (
              <Link
                href="/console/kitchen"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1.5 text-xs text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                <ChefHat className="h-4 w-4" aria-hidden /> {to('kitchenLink')}
              </Link>
            )}
            <button
              type="button"
              onClick={refresh}
              className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--fg-muted)] hover:text-[var(--fg)]"
              title={t('refreshNow')}
              aria-label={t('refreshNow')}
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-screen-2xl px-4 py-6">
        {branchState === 'loading' ? (
          <p className="text-sm text-[var(--fg-muted)]">{t('loadingBranchesEllipsis')}</p>
        ) : branchState === 'error' ? (
          <p className="text-sm text-[var(--danger-text)]">{t('failedToLoadBranches')}</p>
        ) : (
          <LiveOperationsBoard tenantId={tenantId} branchId={branchId} />
        )}
      </div>
    </div>
  )
}

export default function OperationsPage() {
  return (
    <ErrorBoundary feature="Operations Dashboard">
      <PermissionGuard permission="operations.view" fallback={<AccessDenied />}>
        <OperationsContent />
      </PermissionGuard>
    </ErrorBoundary>
  )
}
