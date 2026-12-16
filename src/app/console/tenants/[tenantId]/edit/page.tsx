'use client'

import { use } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { ArrowLeft, ExternalLink } from 'lucide-react'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { TenantCanonicalSettingsForm } from '@/components/admin/TenantCanonicalSettingsForm'
import { QrModalButton } from '@/components/qr/QrModalButton'
import { Avatar, Badge, Skeleton } from '@/components/ui'
import { buttonVariants } from '@/components/ui/Button'
import { useUpdateTenantSettings } from '@/hooks'
import { tenantStatusLabelKey } from '@/lib/provision-result-display'
import { resolveTenantImage } from '@/lib/tenant-branding'
import { normalizeTenantStatus } from '@/lib/tenant-state'
import { tenantService } from '@/services/tenant.service'
import { APP_URL } from '@/constants'
import type { Tenant } from '@/types'

function TenantEditContent({ tenantId }: { tenantId: string }) {
  const t = useTranslations('console')
  const te = useTranslations('console.businessEdit')
  const { data: tenant, isLoading, isError } = useQuery<Tenant>({
    queryKey: ['tenant', tenantId],
    queryFn: () => tenantService.getTenantById(tenantId),
  })
  const initialTab = useSearchParams().get('tab')
  const { mutateAsync: save, isPending } = useUpdateTenantSettings(tenantId)

  if (isLoading) {
    return (
      <div aria-label={t('loadingTenantEllipsis')} role="status" className="mx-auto max-w-4xl space-y-4 py-6">
        <Skeleton className="h-16 w-full max-w-sm" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-72 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    )
  }

  if (isError || !tenant) {
    return (
      <div className="mx-auto max-w-4xl py-6">
        <p className="text-[var(--danger-text)]">{t('tenantNotFoundPeriod')}</p>
        <Link href="/console/tenants" className="mt-2 block text-sm text-[var(--accent-text)] underline">
          {t('backToTenantsLabel')}
        </Link>
      </div>
    )
  }

  const logo = resolveTenantImage(tenant)
  const active = normalizeTenantStatus(tenant.status) === 'ACTIVE'

  return (
    <section aria-label={t('tenantEditAria')} className="mx-auto max-w-4xl py-6">
      <Link
        href={`/console/tenants/${tenantId}`}
        className="mb-4 inline-flex min-h-8 items-center gap-1.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {te('backToBusiness')}
      </Link>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Avatar src={logo} firstName={tenant.name} size="xl" className="rounded-2xl" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-xl font-bold text-[var(--fg)] sm:text-2xl">{t('editColonName', { name: tenant.name })}</h1>
              <Badge variant={active ? 'success' : 'secondary'}>{t(tenantStatusLabelKey(tenant.status))}</Badge>
            </div>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">{te('subtitle')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/${tenant.slug}`}
            target="_blank"
            className={buttonVariants({ variant: 'secondary' })}
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {te('viewPublicPage')}
          </Link>
          {/* Saves on its own, outside the form. */}
          <QrModalButton
            scope="tenant"
            entityId={tenant.id}
            canManage
            publicUrl={`${APP_URL}/${tenant.slug}`}
            publicUrlLabel={t('currentPublicPageLabel')}
            title={t('businessQrTitle')}
            description={t('businessQrDescription')}
            sectionAria={t('businessQrSectionAria')}
          />
        </div>
      </header>
      <TenantCanonicalSettingsForm
        key={tenant.id}
        tenant={tenant}
        onSave={save}
        isPending={isPending}
        initialTab={initialTab}
      />
    </section>
  )
}

export default function TenantEditPage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = use(params)
  return (
    <ErrorBoundary feature="Tenant Edit">
      <PermissionGuard permission="tenant.manage"fallback={<AccessDenied />}>
        <TenantEditContent tenantId={tenantId} />
      </PermissionGuard>
    </ErrorBoundary>
  )
}
