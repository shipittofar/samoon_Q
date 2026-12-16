'use client'

/** Top of the branch page and of its edit page. */
import type { ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ArrowLeft, ExternalLink } from 'lucide-react'
import { Avatar, Badge, Ltr, type BadgeProps } from '@/components/ui'
import { buttonVariants } from '@/components/ui/Button'
import type { Branch, BranchStatus } from '@/types/branch'

const STATUS: Record<BranchStatus, { label: string; variant: BadgeProps['variant'] }> = {
  active: { label: 'statusActive', variant: 'success' },
  inactive: { label: 'statusInactive', variant: 'secondary' },
  maintenance: { label: 'maintenanceLabel', variant: 'warning' },
}

export function BranchHeader({ branch, title, back, publicHref, actions }: {
  branch: Branch
  title: string
  back: { href: string; label: string }
  publicHref?: string
  actions?: ReactNode
}) {
  const t = useTranslations('console')
  const status = STATUS[branch.status]
  return (
    <>
      <Link
        href={back.href}
        className="mb-4 inline-flex min-h-8 items-center gap-1.5 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {back.label}
      </Link>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Avatar src={branch.image} firstName={branch.name} size="xl" className="rounded-2xl" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-xl font-bold text-[var(--fg)] sm:text-2xl">{title}</h1>
              {status && <Badge variant={status.variant}>{t(status.label)}</Badge>}
              {branch.isDefault && <Badge variant="info">{t('defaultBadge')}</Badge>}
            </div>
            <p className="mt-1 text-sm text-[var(--fg-muted)]"><Ltr>{branch.slug}</Ltr></p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {publicHref && (
            <Link href={publicHref} target="_blank" className={buttonVariants({ variant: 'secondary' })}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {t('branchEdit.viewPublicPage')}
            </Link>
          )}
          {actions}
        </div>
      </header>
    </>
  )
}
