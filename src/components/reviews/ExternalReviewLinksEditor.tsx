'use client'

/**
 * Console: the owner's links to their reviews on other sites. Each link has a
 * platform, its address and, optionally, the rating and count shown there
 * (displayed to customers as "as listed on …"). Saved as a whole list.
 */
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { selectClass } from '@/components/superadmin/shared'
import { useAdminBranches } from '@/hooks'
import { apiErrorMessage } from '@/services/superadmin.service'
import { businessReviewService } from '@/services/business-review.service'
import { EXTERNAL_REVIEW_PLATFORMS, type ExternalReviewLink, type ExternalReviewPlatform } from '@/types/business-review'

interface Row {
  platform: ExternalReviewPlatform
  label: string
  url: string
  rating: string
  reviewCount: string
  branchId: string
}

const emptyRow = (): Row => ({ platform: 'google', label: '', url: '', rating: '', reviewCount: '', branchId: '' })

function toRow(link: ExternalReviewLink): Row {
  return {
    platform: link.platform,
    label: link.platform === 'other' ? link.label : '',
    url: link.url,
    rating: link.rating == null ? '' : String(link.rating),
    reviewCount: link.reviewCount == null ? '' : String(link.reviewCount),
    branchId: link.branchId ?? '',
  }
}

export function ExternalReviewLinksEditor({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const t = useTranslations('externalReviews')
  const queryClient = useQueryClient()
  const { data: branches = [] } = useAdminBranches(tenantId)
  const { data } = useQuery({
    queryKey: ['external-review-links', tenantId, 'console'],
    queryFn: () => businessReviewService.getExternalLinks(tenantId),
    enabled: Boolean(tenantId),
  })
  const [rows, setRows] = useState<Row[]>([])
  const [saving, setSaving] = useState(false)
  useEffect(() => setRows((data ?? []).map(toRow)), [data])

  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)))

  const save = async () => {
    setSaving(true)
    try {
      const links: ExternalReviewLink[] = rows
        .filter((r) => r.url.trim())
        .map((r) => ({
          platform: r.platform,
          label: r.label.trim(),
          url: r.url.trim(),
          rating: r.rating === '' ? null : Number(r.rating),
          reviewCount: r.reviewCount === '' ? null : Number(r.reviewCount),
          branchId: r.branchId || null,
        }))
      const saved = await businessReviewService.saveExternalLinks(tenantId, links)
      setRows(saved.map(toRow))
      void queryClient.invalidateQueries({ queryKey: ['external-review-links', tenantId] })
      toast.success(t('saved'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('saveFailed')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 space-y-3" data-testid="external-review-links-editor">
      <div>
        <h2 className="text-base font-semibold text-[var(--fg)]">{t('editorTitle')}</h2>
        <p className="text-sm text-[var(--fg-muted)]">{t('editorHint')}</p>
      </div>
      {rows.length === 0 && <p className="text-sm text-[var(--fg-muted)]">{t('none')}</p>}
      {rows.map((row, i) => (
        <div key={i} className="grid gap-2 rounded-xl border border-[var(--border)] p-3 sm:grid-cols-12 sm:items-end">
          <label className="flex flex-col gap-1 text-xs sm:col-span-3">
            <span className="font-medium text-[var(--fg)]">{t('platform')}</span>
            <select className={selectClass} value={row.platform} disabled={!canEdit} onChange={(e) => set(i, { platform: e.target.value as ExternalReviewPlatform })}>
              {EXTERNAL_REVIEW_PLATFORMS.map((p) => (
                <option key={p} value={p}>{t(`platforms.${p}`)}</option>
              ))}
            </select>
          </label>
          {row.platform === 'other' && (
            <div className="sm:col-span-3">
              <Input label={t('siteName')} value={row.label} disabled={!canEdit} onChange={(e) => set(i, { label: e.target.value })} />
            </div>
          )}
          <div className={row.platform === 'other' ? 'sm:col-span-6' : 'sm:col-span-9'}>
            <Input label={t('url')} dir="ltr" inputMode="url" placeholder="https://" value={row.url} disabled={!canEdit} onChange={(e) => set(i, { url: e.target.value })} />
          </div>
          <div className="sm:col-span-3">
            <Input label={t('rating')} type="number" min={0} max={5} step={0.1} dir="ltr" value={row.rating} disabled={!canEdit} onChange={(e) => set(i, { rating: e.target.value })} />
          </div>
          <div className="sm:col-span-3">
            <Input label={t('reviewCount')} type="number" min={0} dir="ltr" value={row.reviewCount} disabled={!canEdit} onChange={(e) => set(i, { reviewCount: e.target.value })} />
          </div>
          {branches.length > 1 ? (
            <label className="flex flex-col gap-1 text-xs sm:col-span-5">
              <span className="font-medium text-[var(--fg)]">{t('branch')}</span>
              <select className={selectClass} value={row.branchId} disabled={!canEdit} onChange={(e) => set(i, { branchId: e.target.value })}>
                <option value="">{t('allBranches')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>
          ) : (
            <span className="sm:col-span-5" />
          )}
          {canEdit && (
            <div className="flex justify-end sm:col-span-1">
              <Button variant="ghost" size="sm" aria-label={t('remove')} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      ))}
      {canEdit && (
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setRows((r) => [...r, emptyRow()])} disabled={rows.length >= 12}>
            {t('add')}
          </Button>
          <Button size="sm" loading={saving} onClick={save}>
            {t('save')}
          </Button>
        </div>
      )}
      <p className="text-xs text-[var(--fg-muted)]">{t('honestyNote')}</p>
    </section>
  )
}
