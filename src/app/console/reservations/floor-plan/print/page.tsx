'use client'

/**
 * Print sheet of table QR codes: one card per table with its code, name and
 * QR image. ?branch= picks the branch; ?floor=<id|all> or ?tables=<id,id>
 * which tables. Only the sheet is printed, never the console around it.
 */
import { Suspense, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { ArrowLeft, Printer } from 'lucide-react'
import { Skeleton } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { selectClass } from '@/components/superadmin/shared'
import { CARD_SIZES, QrCard, SHEET_GRID, pickTables, type CardSize } from '@/components/floor-plan/QrSheet'
import { useAdminBranches, useConsoleTenantId } from '@/hooks'
import { useFloorPlanDefaults, useTableQrCodes } from '@/hooks/floor-plans'
import { printHint } from '@/services/floor-plan-defaults.service'
import { cn } from '@/utils'

function Sheet() {
  const t = useTranslations('console.floorPlan.print')
  const params = useSearchParams()
  const branchId = params.get('branch') ?? ''
  const tenantId = useConsoleTenantId() ?? ''
  const { data: branches = [] } = useAdminBranches(tenantId)
  const branchName = branches.find((b) => b.id === branchId)?.name ?? ''
  const { data: rows, isLoading, isError, refetch } = useTableQrCodes(branchId || undefined)
  const { print: template } = useFloorPlanDefaults()
  const locale = useLocale()
  // The platform's card size until the owner picks another.
  const [pickedSize, setSize] = useState<CardSize | null>(null)
  const size = pickedSize ?? template.size
  const hint = printHint(template, locale) || t('scanHint')
  const [floor, setFloor] = useState(params.get('tables') ? 'picked' : params.get('floor') ?? 'all')
  const floors = useMemo(() => {
    const seen = new Map<string, string>()
    for (const r of rows ?? []) if (!seen.has(r.floor_id)) seen.set(r.floor_id, r.floor_name)
    return [...seen]
  }, [rows])
  const shown = rows ? pickTables(rows, floor === 'picked' ? null : floor, floor === 'picked' ? params.get('tables') : null) : []

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      {/* Only the sheet goes to paper. */}
      <style>{`@media print {
        @page { size: A4; margin: 10mm; }
        body * { visibility: hidden !important; }
        #qr-print-sheet, #qr-print-sheet * { visibility: visible !important; }
        #qr-print-sheet { position: absolute; inset: 0; padding: 0; }
      }`}</style>
      <Link href="/console/reservations/floor-plan" className="inline-flex items-center gap-1 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t('back')}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--fg)]">{t('title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--fg-muted)]">{t('subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--fg)]">{t('which')}</span>
            <select className={selectClass} value={floor} onChange={(e) => setFloor(e.target.value)}>
              {params.get('tables') && <option value="picked">{t('picked', { count: params.get('tables')!.split(',').filter(Boolean).length })}</option>}
              <option value="all">{t('allFloors')}</option>
              {floors.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[var(--fg)]">{t('size')}</span>
            <select className={selectClass} value={size} onChange={(e) => setSize(e.target.value as CardSize)}>
              {CARD_SIZES.map((s) => <option key={s} value={s}>{t(`sizes.${s}`)}</option>)}
            </select>
          </label>
          <Button leftIcon={<Printer className="h-4 w-4" />} disabled={!shown.length} onClick={() => window.print()}>
            {t('print')}
          </Button>
        </div>
      </div>

      {!branchId ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('noBranch')}</p>
      ) : isError ? (
        <div className="flex items-center gap-3">
          <p className="text-sm text-[var(--fg-muted)]">{t('loadFailed')}</p>
          <Button size="sm" variant="secondary" onClick={() => refetch()}>{t('retry')}</Button>
        </div>
      ) : isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : !shown.length ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('empty')}</p>
      ) : (
        <>
          <p className="text-sm text-[var(--fg-muted)]" aria-live="polite">{t('count', { count: shown.length })}</p>
          <div id="qr-print-sheet" className={cn('grid gap-4 rounded-xl bg-white p-4', SHEET_GRID[size])}>
            {shown.map((row) => (
              <QrCard key={row.table_id} row={row} size={size} branchName={branchName} hint={hint}
                showBranch={template.show_branch} showDetails={template.show_details}
                qrLabel={t('qrAria', { code: row.code })} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default function FloorPlanPrintPage() {
  return (
    <PermissionGuard permission="reservations.view" fallback={<AccessDenied />}>
      <ErrorBoundary feature="FloorPlanPrint">
        <Suspense fallback={<Skeleton className="m-6 h-96" />}>
          <Sheet />
        </Suspense>
      </ErrorBoundary>
    </PermissionGuard>
  )
}
