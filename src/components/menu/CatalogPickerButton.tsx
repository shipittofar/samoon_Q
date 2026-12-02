'use client'

/**
 * "Suggestions" — the owner picks ready-made categories, items, tags or option
 * groups from the platform catalog and they are copied into the branch (an
 * item brings its category, tags and option groups along). Entries the branch
 * already has are shown but can't be picked again.
 */
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { Check, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { ErrorBox } from '@/components/superadmin/shared'
import { useAdminBranches, useConsoleTenantId } from '@/hooks'
import { apiErrorMessage } from '@/services/superadmin.service'
import { catalogService, type CatalogKind, type CatalogSuggestion } from '@/services/catalog.service'
import { resolveMediaUrl } from '@/utils/media-url'

const MENU_QUERY_PREFIXES = ['console-categories', 'console-menu-items', 'console-menu-item', 'console-menu-tags', 'console-extra-groups', 'console-extras']

export function CatalogPickerButton({
  kind,
  branchId,
  onAdded,
}: {
  kind: CatalogKind
  branchId: string
  onAdded?: () => void
}) {
  const t = useTranslations('superadmin')
  const locale = useLocale()
  const queryClient = useQueryClient()
  const tenantId = useConsoleTenantId() ?? ''
  const { data: branches = [] } = useAdminBranches(tenantId)

  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<CatalogSuggestion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [allBranches, setAllBranches] = useState(false)
  const [adding, setAdding] = useState(false)
  const [result, setResult] = useState<string | null>(null)

  const load = () => {
    setRows(null)
    setError(null)
    catalogService
      .suggestions(branchId, kind, { language: locale })
      .then((data) => {
        setRows(data)
        setPrices(Object.fromEntries(data.filter((r) => r.suggested_price != null).map((r) => [r.id, String(Number(r.suggested_price))])))
      })
      .catch((err) => setError(apiErrorMessage(err, t('common.error'))))
  }

  const show = () => {
    setOpen(true)
    setPicked([])
    setSearch('')
    setResult(null)
    setAllBranches(false)
    load()
  }

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (rows ?? []).filter(
      (r) => !needle || r.name.toLowerCase().includes(needle) || (r.category ?? '').toLowerCase().includes(needle),
    )
  }, [rows, search])
  const pickable = visible.filter((r) => !r.already_added)
  const allPicked = pickable.length > 0 && pickable.every((r) => picked.includes(r.id))

  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  const add = async () => {
    setAdding(true)
    setError(null)
    setResult(null)
    try {
      const others = allBranches ? branches.map((b) => b.id).filter((id) => id !== branchId) : []
      const r = await catalogService.importSelection(branchId, {
        kind,
        ids: picked,
        branch_ids: others,
        language: locale,
        ...(kind === 'items' ? { prices: Object.fromEntries(picked.map((id) => [id, prices[id] ?? '0'])) } : {}),
      })
      const parts = (['categories', 'items', 'tags', 'extra-groups'] as const)
        .filter((k) => r.created[k] > 0)
        .map((k) => t('catalogPicker.createdCount', { count: r.created[k], kind: t(`catalog.kinds.${k}`) }))
      setResult(
        [
          parts.length ? t('catalogPicker.addedSummary', { list: parts.join(' · ') }) : t('catalogPicker.nothingNew'),
          r.skipped[kind] > 0 ? t('catalogPicker.skipped', { count: r.skipped[kind] }) : '',
          r.branches > 1 ? t('catalogPicker.branches', { count: r.branches }) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      )
      setPicked([])
      void queryClient.invalidateQueries({
        predicate: (q) => typeof q.queryKey[0] === 'string' && MENU_QUERY_PREFIXES.includes(q.queryKey[0]),
      })
      onAdded?.()
      load()
    } catch (err) {
      setError(apiErrorMessage(err, t('common.error')))
    } finally {
      setAdding(false)
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<Sparkles className="h-4 w-4" />}
        onClick={show}
        disabled={!branchId}
        title={branchId ? undefined : t('ownerTemplates.noBranch')}
        data-testid={`catalog-picker-${kind}`}
      >
        {t('catalogPicker.button')}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t(`catalogPicker.title.${kind}`)} description={t('catalogPicker.description')} size="lg">
        <div className="space-y-3" data-testid="catalog-picker">
          {result && (
            <div role="status" className="rounded-xl bg-[var(--success-subtle)] p-3 text-sm text-[var(--success-text)]">
              {result}
            </div>
          )}
          {error && <ErrorBox message={error} onRetry={rows === null ? load : undefined} />}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex-1">
              <Input aria-label={t('common.search')} placeholder={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {pickable.length > 0 && (
              <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-[var(--fg)]">
                <input
                  type="checkbox"
                  checked={allPicked}
                  onChange={() =>
                    setPicked(allPicked ? picked.filter((id) => !pickable.some((r) => r.id === id)) : Array.from(new Set([...picked, ...pickable.map((r) => r.id)])))
                  }
                />
                {t('catalogPicker.selectAll')}
              </label>
            )}
          </div>

          {rows === null && !error && <p className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>}
          {rows?.length === 0 && <p className="py-6 text-center text-sm text-[var(--fg-muted)]">{t('catalogPicker.empty')}</p>}
          {rows && rows.length > 0 && visible.length === 0 && <p className="py-6 text-center text-sm text-[var(--fg-muted)]">{t('common.noResults')}</p>}

          <ul className="max-h-[50vh] divide-y divide-[var(--border)] overflow-y-auto rounded-xl border border-[var(--border)]">
            {visible.map((row) => {
              const checked = picked.includes(row.id)
              return (
                <li key={row.id} className={`flex items-start gap-3 p-3 ${row.already_added ? 'opacity-60' : ''}`}>
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0"
                    aria-label={row.name}
                    checked={checked || row.already_added}
                    disabled={row.already_added}
                    onChange={() => togglePick(row.id)}
                  />
                  {row.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={resolveMediaUrl(row.image_url)} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" loading="lazy" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-[var(--fg)]">
                      {row.icon && <span aria-hidden="true">{row.icon}</span>}
                      {row.color && <span className="inline-block h-3 w-3 rounded-full" style={{ background: row.color }} aria-hidden="true" />}
                      {row.name}
                      {row.already_added && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-subtle)] px-2 py-0.5 text-xs text-[var(--success-text)]">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          {t('catalogPicker.added')}
                        </span>
                      )}
                    </p>
                    {row.category && <p className="text-xs text-[var(--fg-muted)]">{row.category}</p>}
                    {row.description && <p className="text-sm text-[var(--fg-muted)] line-clamp-2">{row.description}</p>}
                    {((row.tags?.length ?? 0) > 0 || (row.extra_groups?.length ?? 0) > 0) && (
                      <p className="mt-1 text-xs text-[var(--fg-muted)]">{[...(row.tags ?? []), ...(row.extra_groups ?? [])].join(' · ')}</p>
                    )}
                    {row.extras && row.extras.length > 0 && (
                      <p className="mt-1 text-xs text-[var(--fg-muted)] line-clamp-2">
                        {row.extras.map((x) => (Number(x.price) > 0 ? `${x.name} (+${Number(x.price).toLocaleString(locale)})` : x.name)).join(' · ')}
                      </p>
                    )}
                  </div>
                  {kind === 'items' && !row.already_added && (
                    <div className="w-32 shrink-0">
                      <Input
                        aria-label={t('catalogPicker.priceFor', { name: row.name })}
                        type="number"
                        min={0}
                        inputMode="decimal"
                        value={prices[row.id] ?? ''}
                        onChange={(e) => {
                          setPrices((p) => ({ ...p, [row.id]: e.target.value }))
                          if (!checked) togglePick(row.id)
                        }}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          {kind === 'items' && pickable.length > 0 && <p className="text-xs text-[var(--fg-muted)]">{t('catalogPicker.priceHint')}</p>}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {branches.length > 1 ? (
              <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-[var(--fg)]">
                <input type="checkbox" checked={allBranches} onChange={(e) => setAllBranches(e.target.checked)} />
                {t('catalogPicker.allBranches', { count: branches.length })}
              </label>
            ) : (
              <span />
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                {t('catalogPicker.close')}
              </Button>
              <Button loading={adding} disabled={picked.length === 0} onClick={add}>
                {t('catalogPicker.addSelected', { count: picked.length })}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  )
}
