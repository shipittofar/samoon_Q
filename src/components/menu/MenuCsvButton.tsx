'use client'

/**
 * Console menu — import / export the branch's own menu as a CSV file
 * (items, categories or tags). Check first, then import; see CatalogCsvDialog.
 * Shown only to users who may change the menu (menu.manage).
 */
import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { FileSpreadsheet } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { CatalogCsvDialog } from '@/components/superadmin/CatalogCsvDialog'
import { usePermission } from '@/hooks'
import { branchMenuCsvService, type CsvKind } from '@/services/catalog.service'

export function MenuCsvButton({
  branchId,
  kind = 'items',
  onImported,
}: {
  branchId: string
  kind?: CsvKind
  onImported: () => void
}) {
  const t = useTranslations('superadmin')
  const canManage = usePermission('menu.manage')
  const [open, setOpen] = useState(false)
  const service = useMemo(() => branchMenuCsvService(branchId), [branchId])

  if (!canManage) return null
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<FileSpreadsheet className="h-4 w-4" />}
        onClick={() => setOpen(true)}
        disabled={!branchId}
      >
        {t('csv.branchButton')}
      </Button>
      {open && (
        <CatalogCsvDialog
          open
          onClose={() => setOpen(false)}
          initialKind={kind}
          onImported={onImported}
          service={service}
          scope="branch"
        />
      )}
    </>
  )
}
