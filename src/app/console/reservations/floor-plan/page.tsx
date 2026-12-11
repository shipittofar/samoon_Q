'use client'

/** A branch's floor plan: floors, tables, seats and fixed things, drawn to scale. */
import { useCallback, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ArrowLeft } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { selectClass } from '@/components/superadmin/shared'
import { FloorPlanEditor } from '@/components/floor-plan/FloorPlanEditor'
import { useAdminBranches, useConsoleBranchId, useConsoleTenantId } from '@/hooks'
import { useConsoleFloorPlan, useSaveFloorPlan } from '@/hooks/floor-plans'

function Content() {
  const t = useTranslations('console.floorPlan')
  const tenantId = useConsoleTenantId() ?? ''
  const currentBranch = useConsoleBranchId()
  const { data: branches = [] } = useAdminBranches(tenantId)
  const [picked, setPicked] = useState('')
  // Like the reservation times page: never silently pick "the first" of many branches.
  const [onlyBranch] = branches.length === 1 ? branches : []
  const branchId = picked || currentBranch || onlyBranch?.id || ''
  const branchName = branches.find((b) => b.id === branchId)?.name ?? ''
  const { data, isError, refetch } = useConsoleFloorPlan(branchId || undefined)
  const saveMutation = useSaveFloorPlan(branchId || undefined)
  const [dirty, setDirty] = useState(false)
  const [reloads, setReloads] = useState(0)

  const pickBranch = (id: string) => {
    if (dirty && !window.confirm(t('leaveUnsaved'))) return
    setDirty(false)
    setPicked(id)
  }
  const reload = useCallback(async () => {
    await refetch()
    setDirty(false)
    setReloads((n) => n + 1)
  }, [refetch])

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-6">
      <Link href="/console/reservations" className="inline-flex items-center gap-1 min-h-[24px] py-0.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t('back')}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--fg)]">{t('title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--fg-muted)]">{t('subtitle')}</p>
        </div>
        {branches.length > 1 && (
          <label className="flex min-w-[220px] flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--fg)]">{t('branch')}</span>
            <select className={selectClass} value={branchId} onChange={(e) => pickBranch(e.target.value)}>
              {!branchId && <option value="" disabled>{t('pickBranch')}</option>}
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {!branchId ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('pickBranch')}</p>
      ) : isError ? (
        <div className="flex items-center gap-3">
          <p className="text-sm text-[var(--fg-muted)]">{t('loadFailed')}</p>
          <Button size="sm" variant="secondary" onClick={() => refetch()}>{t('retry')}</Button>
        </div>
      ) : !data ? (
        <Skeleton className="h-[60vh] w-full" />
      ) : (
        <FloorPlanEditor
          key={`${branchId}:${reloads}`}
          branchId={branchId}
          branchName={branchName}
          plan={data}
          save={(body) => saveMutation.mutateAsync(body)}
          onDirtyChange={setDirty}
          onReload={() => void reload()}
        />
      )}
    </div>
  )
}

export default function FloorPlanPage() {
  return (
    <PermissionGuard permission="reservations.view" fallback={<AccessDenied />}>
      <ErrorBoundary feature="FloorPlan">
        <Content />
      </ErrorBoundary>
    </PermissionGuard>
  )
}
