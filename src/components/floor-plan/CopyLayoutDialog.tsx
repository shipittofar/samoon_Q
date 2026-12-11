'use client'

/** Copy the saved layout of one branch to other branches of the business. */
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui'
import { useCopyFloorPlan, useFloorPlanBranches } from '@/hooks/floor-plans'
import { floorPlanErrorCode, floorPlanTakenBranches } from '@/services/floor-plan.service'
import { apiErrorMessage } from '@/services/superadmin.service'

export function CopyLayoutDialog({ open, onClose, branchId, branchName }: {
  open: boolean; onClose: () => void; branchId: string; branchName: string
}) {
  const t = useTranslations('console.floorPlan.copy')
  const locale = useLocale()
  const list = (names: string[]) => new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)
  const { data: branches, isLoading } = useFloorPlanBranches()
  const copy = useCopyFloorPlan(branchId)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [replace, setReplace] = useState(false)
  const others = useMemo(() => (branches ?? []).filter((b) => b.branch_id !== branchId), [branches, branchId])
  const replacing = others.filter((b) => picked.has(b.branch_id) && b.has_plan)

  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const close = () => {
    setPicked(new Set())
    setReplace(false)
    onClose()
  }

  const submit = () =>
    copy.mutate({ targetIds: [...picked], replace }, {
      onSuccess: ({ copied }) => {
        toast.success(t('done', { count: copied.length }))
        close()
      },
      onError: (err) => {
        if (floorPlanErrorCode(err) === 'floor_plan_exists') {
          // Someone gave a branch a layout meanwhile: ask again.
          const taken = new Set(floorPlanTakenBranches(err))
          setReplace(false)
          toast.error(t('nowTaken', { names: list(others.filter((b) => taken.has(b.branch_id)).map((b) => b.branch_name)) }))
        } else {
          toast.error(apiErrorMessage(err, t('failed')))
        }
      },
    })

  return (
    <Modal open={open} onClose={close} title={t('title')} description={t('subtitle', { branch: branchName })} size="md">
      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : others.length === 0 ? (
        <p className="text-sm text-[var(--fg-muted)]">{t('noOtherBranches')}</p>
      ) : (
        <div className="space-y-4">
          <ul className="max-h-72 space-y-1.5 overflow-y-auto">
            {others.map((b) => (
              <li key={b.branch_id}>
                <label className={`flex items-center gap-3 rounded-lg border border-[var(--border)] p-2.5 ${b.can_edit ? 'cursor-pointer hover:bg-[var(--card-hover)]' : 'opacity-60'}`}>
                  <input type="checkbox" className="h-4 w-4" disabled={!b.can_edit} checked={picked.has(b.branch_id)} onChange={() => toggle(b.branch_id)} />
                  <span className="flex-1">
                    <span className="block text-sm font-medium text-[var(--fg)]">{b.branch_name}</span>
                    <span className="block text-xs text-[var(--fg-muted)]">
                      {!b.can_edit ? t('noRights') : b.has_plan ? t('hasPlan', { tables: b.tables, seats: b.seats }) : t('noPlan')}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {replacing.length > 0 && (
            <label className="flex items-start gap-2 rounded-lg bg-[var(--warning-subtle)] p-2.5 text-sm text-[var(--warning-text)]">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              <span>{t('confirmReplace', { names: list(replacing.map((b) => b.branch_name)) })}</span>
            </label>
          )}
          <p className="text-xs text-[var(--fg-muted)]">{t('note')}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={close}>{t('cancel')}</Button>
            <Button size="sm" loading={copy.isPending} disabled={!picked.size || (replacing.length > 0 && !replace)} onClick={submit}>
              {t('submit', { count: picked.size })}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
