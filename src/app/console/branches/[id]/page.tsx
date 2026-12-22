'use client'

import { use, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Pencil } from 'lucide-react'
import {
  useActivateBranch,
  useAdminBranch,
  useAdminBranches,
  useBranchAccess,
  useConsoleAdminBranchMetrics,
  useConsoleDeleteBranch,
  useConsoleTenantId,
  useDeactivateBranch,
  useMaintenanceBranch,
  usePermission,
  useSetDefaultBranch,
} from '@/hooks'
import { useConsoleWorkspace } from '@/hooks/console-workspace'
import { useMoney } from '@/hooks/use-money'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { SettingsCard } from '@/components/admin/tenant-settings-controls'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { QrModalButton } from '@/components/qr/QrModalButton'
import { Skeleton } from '@/components/ui'
import { Button, buttonVariants } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { APP_URL } from '@/constants'
import { tenantShowsCuisines } from '@/lib/branch-catalog'
import { tenantService } from '@/services/tenant.service'
import type { Branch } from '@/types/branch'
import type { BranchSection } from '@/types/branch-form'
import { BranchHeader } from '../BranchHeader'
import { BranchSectionCard } from '../BranchSectionCard'

/** In page order; `wide` ones take both columns. */
const SECTIONS: { section: BranchSection; wide?: boolean }[] = [
  { section: 'basics' },
  { section: 'contact' },
  { section: 'location', wide: true },
  { section: 'serviceArea' },
  { section: 'hours' },
  { section: 'ordering' },
  { section: 'payments' },
  { section: 'delivery' },
  { section: 'reservations' },
  { section: 'images' },
  { section: 'features' },
]

function BranchDetailContent({ id }: { id: string }) {
  const t = useTranslations('console')
  const tenantId = useConsoleTenantId() ?? ''
  const { data: branch, isLoading } = useAdminBranch(id)
  const { data: tenant } = useQuery({
    queryKey: ['tenant', tenantId],
    queryFn: () => tenantService.getTenantById(tenantId),
    enabled: !!tenantId,
  })
  const canEdit = usePermission('branches.update')

  if (isLoading) {
    return (
      <div role="status" aria-label={t('loadingBranchEllipsis')} className="mx-auto max-w-6xl space-y-4 py-6">
        <Skeleton className="h-16 w-full max-w-sm" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    )
  }
  if (!branch) return <p className="p-6 text-[var(--danger-text)]">{t('branchNotFoundPeriod')}</p>

  const showCuisines = tenantShowsCuisines(tenant?.businessTypes) || Boolean(branch.cuisines?.length)
  const publicPath = tenant?.slug ? `/${tenant.slug}/${branch.slug}` : undefined

  return (
    <div className="mx-auto max-w-6xl py-6">
      <BranchHeader
        branch={branch}
        title={branch.name}
        back={{ href: '/console/branches', label: t('branchEdit.backToBranches') }}
        publicHref={publicPath}
        actions={
          <>
            <QrModalButton
              scope="branch"
              entityId={branch.id}
              tenantId={tenantId || undefined}
              canManage={canEdit}
              publicUrl={publicPath ? `${APP_URL}${publicPath}` : undefined}
              publicUrlLabel={t('currentPublicPageLabel')}
              title={t('branchQrTitle')}
              description={t('branchQrDescription')}
              sectionAria={t('branchQrSectionAria')}
            />
            {canEdit && (
              <Link href={`/console/branches/${id}/edit`} className={buttonVariants()}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                {t('editBranchLabel')}
              </Link>
            )}
          </>
        }
      />
      {/* Dense: the card after an opened (full-width) one fills the gap it leaves. */}
      <div className="grid grid-flow-row-dense gap-4 lg:grid-cols-2">
        <BranchMetricsCard branch={branch} />
        {SECTIONS.map(({ section, wide }) => (
          <BranchSectionCard key={section} section={section} wide={wide} branch={branch} canEdit={canEdit} showCuisines={showCuisines} businessTypes={tenant?.businessTypes} />
        ))}
        <BranchStateCard branch={branch} tenantId={tenantId} />
      </div>
    </div>
  )
}

function BranchMetricsCard({ branch }: { branch: Branch }) {
  const t = useTranslations('console')
  const money = useMoney()
  const { data: metrics } = useConsoleAdminBranchMetrics(branch.id)
  if (!metrics) return null
  const stats: [string, string | number][] = [
    [t('customerTableHeaders.orders'), metrics.totalOrders],
    [t('revenueLabel'), money.formatIn(metrics.totalRevenue, branch.currency)],
    [t('customerTableHeaders.avgOrder'), money.formatIn(metrics.averageOrderValue, branch.currency)],
    [t('breadcrumbs.customers'), metrics.totalCustomers],
    [t('breadcrumbs.reservations'), metrics.totalReservations],
    [t('breadcrumbs.staff'), metrics.staffCount],
  ]
  return (
    <div className="min-w-0 lg:col-span-2">
      <SettingsCard
        title={t('branchEdit.metrics.title', { period: t(`branchEdit.metrics.${metrics.period}`) })}
        action={
          <Link href={`/console/branches/${branch.id}/analytics`} className="text-sm font-medium text-[var(--accent-text)] hover:underline">
            {t('branchEdit.metrics.link')}
          </Link>
        }
      >
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {stats.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-[var(--fg-muted)]">{label}</dt>
              <dd className="mt-1 break-words text-lg font-semibold text-[var(--fg)]">{value}</dd>
            </div>
          ))}
        </dl>
      </SettingsCard>
    </div>
  )
}

/** Open, paused or closed; the default branch; deleting. */
function BranchStateCard({ branch, tenantId }: { branch: Branch; tenantId: string }) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit.state')
  const router = useRouter()
  const { id } = branch
  const { selectedBranch } = useConsoleWorkspace()
  const { data: siblingBranches = [] } = useAdminBranches(tenantId)
  const activate = useActivateBranch()
  const deactivate = useDeactivateBranch()
  const maintenance = useMaintenanceBranch()
  const setDefault = useSetDefaultBranch()
  const deleteBranch = useConsoleDeleteBranch()
  const canManage = usePermission('branches.manage')
  const canEdit = usePermission('branches.update')
  const canDelete = usePermission('branches.delete')
  const [deleteOpen, setDeleteOpen] = useState(false)
  if (!canManage && !canEdit && !canDelete) return null

  const isOnlyBranch = siblingBranches.length <= 1
  const onError = () => toast.error(t('failedToUpdateBranchRetry'))

  const confirmDelete = () => {
    if (deleteBranch.isPending) return
    deleteBranch.mutate(id, {
      onSuccess: () => {
        toast.success(t('branchDeletedSuccessfully'))
        setDeleteOpen(false)
        router.push('/console/branches')
      },
      onError: (err) => {
        toast.error(err instanceof Error && err.message === 'last_branch' ? t('cannotDeleteLastBranch') : t('failedToDeleteBranchRetry'))
      },
    })
  }

  return (
    <div className="min-w-0 lg:col-span-2">
      <SettingsCard title={te('title')} hint={te(`now.${branch.status}`)}>
        <div className="flex flex-wrap gap-2">
          {canManage && branch.status !== 'active' && (
            <Button type="button" loading={activate.isPending} onClick={() => activate.mutate(id, { onError })}>{te('activate')}</Button>
          )}
          {canManage && branch.status !== 'maintenance' && (
            <Button type="button" variant="secondary" loading={maintenance.isPending} onClick={() => maintenance.mutate(id, { onError })}>
              {te('maintenance')}
            </Button>
          )}
          {canManage && branch.status !== 'inactive' && (
            <Button type="button" variant="secondary" loading={deactivate.isPending} onClick={() => deactivate.mutate(id, { onError })}>
              {te('deactivate')}
            </Button>
          )}
          {canEdit && !branch.isDefault && (
            <Button
              type="button"
              variant="secondary"
              loading={setDefault.isPending}
              onClick={() => setDefault.mutate(id, { onSuccess: () => toast.success(t('defaultBranchUpdated')), onError })}
            >
              {t('setAsDefaultLabel')}
            </Button>
          )}
          {canDelete && (
            <Button type="button" variant="destructive" className="ms-auto" disabled={isOnlyBranch} onClick={() => setDeleteOpen(true)}>
              {t('deleteBranchLabel')}
            </Button>
          )}
        </div>
        {canDelete && isOnlyBranch && <p className="mt-3 text-xs text-[var(--fg-muted)]">{t('cannotDeleteLastBranch')}</p>}
      </SettingsCard>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title={t('deleteBranchLabel')} size="sm">
        <p className="mb-3 text-[var(--fg-muted)]">{t('confirmDeleteBranch', { name: branch.name })}</p>
        {selectedBranch?.id === id && <p className="mb-3 text-sm text-[var(--warning-text)]">{t('deleteActiveBranchWarning')}</p>}
        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="flex-1" onClick={() => setDeleteOpen(false)}>{t('cancel')}</Button>
          <Button type="button" variant="destructive" className="flex-1" loading={deleteBranch.isPending} onClick={confirmDelete}>
            {t('deleteAction')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}

export default function BranchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  // Phase 9.4 — defense-in-depth only (see useBranchAccess()'s doc
  // comment): a direct navigation to a branch outside the session's
  // branchAccess must not reach BranchDetailContent (and therefore must
  // not fire useAdminBranch()/useAdminBranchMetrics() etc.) at all. The
  // backend remains the actual enforcement point for these endpoints.
  const hasBranchAccess = useBranchAccess(id)
  return (
    <ErrorBoundary feature="Branch Detail">
      <PermissionGuard permission="branches.view" fallback={<AccessDenied />}>
        {hasBranchAccess ? <BranchDetailContent id={id} /> : <AccessDenied />}
      </PermissionGuard>
    </ErrorBoundary>
  )
}
