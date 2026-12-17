'use client'

/**
 * Items a menu scan added that customers do not see yet, with one button that
 * shows them all. Without it the console looks complete while the branch menu
 * has none of the new dishes. Renders nothing when there are none.
 */
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { Eye } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ErrorLine, Notice } from '@/components/menu/MenuScanButton'
import { menuScanService, scanError } from '@/services/menu-scan.service'

const MENU_LISTS = [
  'menu-items', 'categories', 'available-menu-tags', 'available-ingredients',
  'console-menu-items', 'console-categories', 'console-menu-tags', 'menu-scan-hidden',
]

/** The menu changed in bulk: refetch it in the console and on the branch menu. */
export function refreshMenuLists(queryClient: QueryClient): void {
  for (const key of MENU_LISTS) void queryClient.invalidateQueries({ queryKey: [key] })
}

export function HiddenScanItems({ branchId, scanId, className }: { branchId: string; scanId?: string; className?: string }) {
  const t = useTranslations('menuScan')
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState(0)
  const [error, setError] = useState<ReturnType<typeof scanError> | null>(null)
  const { data: count = 0 } = useQuery({
    queryKey: ['menu-scan-hidden', branchId, scanId ?? ''],
    queryFn: () => menuScanService.hiddenCount(branchId, scanId),
    enabled: !!branchId,
  })

  const show = async () => {
    setBusy(true)
    setError(null)
    try {
      setShown(await menuScanService.showHidden(branchId, scanId))
      refreshMenuLists(queryClient)
    } catch (e) {
      setError(scanError(e))
    } finally {
      setBusy(false)
    }
  }

  if (count === 0 && shown === 0) return null
  return (
    <div className={className}>
      {count > 0 ? (
        <Notice tone="warn">
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1">{t('hiddenItems', { count })}</span>
            <Button size="sm" leftIcon={<Eye className="h-4 w-4" />} onClick={show} disabled={busy}>
              {busy ? t('showingHidden') : t('showHidden')}
            </Button>
          </div>
        </Notice>
      ) : (
        <Notice tone="info">{t('hiddenShown', { count: shown })}</Notice>
      )}
      {error && <div className="mt-2"><ErrorLine error={error} /></div>}
    </div>
  )
}
