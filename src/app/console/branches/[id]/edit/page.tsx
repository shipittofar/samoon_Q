'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useQuery } from '@tanstack/react-query'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { SettingsTabs, UnsavedBar } from '@/components/admin/settings-tabs'
import { QrManagementPanel } from '@/components/qr/QrManagementPanel'
import { Skeleton } from '@/components/ui'
import { APP_URL } from '@/constants'
import { useAdminBranch, useBranchAccess } from '@/hooks'
import { useBranchEdit } from '@/hooks/use-branch-edit'
import { tenantShowsCuisines } from '@/lib/branch-catalog'
import { tenantService } from '@/services/tenant.service'
import type { Branch } from '@/types/branch'
import { sectionOfBranchField, type BranchField } from '@/types/branch-form'
import { BranchFormFields } from '../../BranchFormFields'
import { BranchHeader } from '../../BranchHeader'
import { BRANCH_TABS, isBranchTab, tabOfBranchSection, type BranchTab } from '../../branch-sections'

function EditBranchForm({ branch }: { branch: Branch }) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit')
  const requestedTab = useSearchParams().get('tab')
  const [tab, setTab] = useState<BranchTab>(isBranchTab(requestedTab) ? requestedTab : 'basics')
  const { data: tenant } = useQuery({
    queryKey: ['tenant', branch.tenantId],
    queryFn: () => tenantService.getTenantById(branch.tenantId),
    enabled: !!branch.tenantId,
  })

  // After a refused save: open the tab of the wrong field, then bring it into view.
  const [focusField, setFocusField] = useState<BranchField | null>(null)
  useEffect(() => {
    if (!focusField) return
    const field = document.getElementById(`branch-${focusField}`)
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'center' })
    setFocusField(null)
  }, [focusField])

  const edit = useBranchEdit(branch, {
    onInvalid: (field) => {
      setTab(tabOfBranchSection(sectionOfBranchField(field)))
      setFocusField(field)
    },
  })
  const wrongTabs = (Object.keys(edit.errors) as BranchField[]).map((field) => tabOfBranchSection(sectionOfBranchField(field)))

  return (
    <section aria-label={t('editBranchLabel')} className="mx-auto max-w-4xl py-6">
      <BranchHeader
        branch={branch}
        title={t('editColonName', { name: branch.name })}
        back={{ href: `/console/branches/${branch.id}`, label: te('backToBranch') }}
        publicHref={tenant?.slug ? `/${tenant.slug}/${branch.slug}` : undefined}
      />
      <SettingsTabs
        tabs={(Object.keys(BRANCH_TABS) as BranchTab[]).map((key) => ({
          key,
          label: te(`tabs.${key}`),
          hasError: wrongTabs.includes(key),
        }))}
        value={tab}
        onChange={setTab}
      >
        {tab === 'qr' ? (
          // Saves on its own, outside the form.
          <QrManagementPanel
            scope="branch"
            entityId={branch.id}
            tenantId={branch.tenantId || undefined}
            canManage
            publicUrl={tenant?.slug ? `${APP_URL}/${tenant.slug}/${branch.slug}` : undefined}
            publicUrlLabel={t('currentPublicPageLabel')}
            title={t('branchQrTitle')}
            description={t('branchQrDescription')}
            sectionAria={t('branchQrSectionAria')}
          />
        ) : (
          <BranchFormFields
            sections={BRANCH_TABS[tab]}
            form={edit.form}
            onChange={edit.change}
            errors={edit.errors}
            showCuisines={tenantShowsCuisines(tenant?.businessTypes) || edit.form.cuisines.length > 0}
            currency={branch.currency}
          />
        )}
      </SettingsTabs>
      {(edit.dirty || edit.saving) && (
        <UnsavedBar saving={edit.saving} onDiscard={edit.discard} onSave={() => void edit.save()} />
      )}
    </section>
  )
}

function EditBranchContent({ id }: { id: string }) {
  const t = useTranslations('console')
  const { data: branch, isLoading } = useAdminBranch(id)

  if (isLoading) {
    return (
      <div role="status" aria-label={t('loadingBranchEllipsis')} className="mx-auto max-w-4xl space-y-4 py-6">
        <Skeleton className="h-16 w-full max-w-sm" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    )
  }
  if (!branch) {
    return (
      <div className="mx-auto max-w-4xl py-6">
        <p className="text-[var(--danger-text)]">{t('branchNotFoundPeriod')}</p>
        <Link href="/console/branches" className="mt-2 block text-sm text-[var(--accent-text)] underline">
          {t('branchEdit.backToBranches')}
        </Link>
      </div>
    )
  }
  return <EditBranchForm key={branch.id} branch={branch} />
}

export default function EditBranchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const hasBranchAccess = useBranchAccess(id)
  return (
    <ErrorBoundary feature="Edit Branch">
      <PermissionGuard permission="branches.update" fallback={<AccessDenied />}>
        {hasBranchAccess ? <EditBranchContent id={id} /> : <AccessDenied />}
      </PermissionGuard>
    </ErrorBoundary>
  )
}
