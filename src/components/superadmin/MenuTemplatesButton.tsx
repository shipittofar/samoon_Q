'use client'

/**
 * Owner console: "Ready-made menus", step by step.
 *   1. choose a menu prepared by the platform for this kind of business;
 *   2. tick the items you want (whole sections at once) and set your prices;
 *   3. choose the branches, review, and add.
 * Items come with their sections, tags, option groups and pictures; what the
 * branch already has is shown as added and never added twice.
 */
import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, BookOpen, Check } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Card } from '@/components/ui'
import { ErrorBox } from '@/components/superadmin/shared'
import { useAdminBranches, useConsoleTenantId } from '@/hooks'
import { apiErrorMessage, menuTemplateService, type MenuTemplatePreview } from '@/services/superadmin.service'
import { resolveMediaUrl } from '@/utils/media-url'

type Step = 'choose' | 'pick' | 'review' | 'done'
const MENU_QUERY_PREFIXES = ['console-categories', 'console-menu-items', 'console-menu-item', 'console-menu-tags', 'console-extra-groups', 'console-extras']

export function MenuTemplatesButton({ branchId, onApplied }: { branchId: string; onApplied: () => void }) {
  const t = useTranslations('superadmin')
  const locale = useLocale()
  const queryClient = useQueryClient()
  const tenantId = useConsoleTenantId() ?? ''
  const { data: branches = [] } = useAdminBranches(tenantId)

  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('choose')
  const [templates, setTemplates] = useState<MenuTemplatePreview[] | null>(null)
  const [menu, setMenu] = useState<MenuTemplatePreview | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [allBranches, setAllBranches] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)
  const [result, setResult] = useState<string | null>(null)

  const load = () => {
    setTemplates(null)
    setError(null)
    menuTemplateService
      .forBranch(branchId, locale)
      .then(setTemplates)
      .catch((err) => setError(apiErrorMessage(err, t('common.error'))))
  }

  const show = () => {
    setOpen(true)
    setStep('choose')
    setMenu(null)
    setResult(null)
    load()
  }

  const choose = (tpl: MenuTemplatePreview) => {
    const fresh = tpl.categories.flatMap((c) => c.items).filter((i) => !i.already_added)
    setMenu(tpl)
    setPicked(fresh.map((i) => i.id))
    setPrices(Object.fromEntries(fresh.map((i) => [i.id, String(Number(i.suggested_price ?? 0))])))
    setAllBranches(false)
    setError(null)
    setStep('pick')
  }

  const selected = new Set(picked)
  const chosenSections = useMemo(
    () =>
      (menu?.categories ?? [])
        .map((c) => ({ ...c, items: c.items.filter((i) => selected.has(i.id)) }))
        .filter((c) => c.items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [menu, picked],
  )
  const targetBranchCount = allBranches ? Math.max(branches.length, 1) : 1

  const setMany = (ids: string[], on: boolean) => {
    const next = new Set(picked)
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
    setPicked([...next])
  }

  const apply = async () => {
    if (!menu) return
    setApplying(true)
    setError(null)
    try {
      const r = await menuTemplateService.apply(branchId, menu.id, {
        item_ids: picked,
        prices: Object.fromEntries(picked.map((id) => [id, prices[id] ?? '0'])),
        branch_ids: allBranches ? branches.map((b) => b.id).filter((id) => id !== branchId) : [],
        language: locale,
      })
      const parts = (['categories', 'items', 'tags', 'extra-groups'] as const)
        .filter((k) => r.created[k] > 0)
        .map((k) => t('catalogPicker.createdCount', { count: r.created[k], kind: t(`catalog.kinds.${k}`) }))
      setResult(
        [
          parts.length ? t('catalogPicker.addedSummary', { list: parts.join(' · ') }) : t('catalogPicker.nothingNew'),
          r.skipped.items > 0 ? t('catalogPicker.skipped', { count: r.skipped.items }) : '',
          r.branches > 1 ? t('catalogPicker.branches', { count: r.branches }) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      )
      void queryClient.invalidateQueries({
        predicate: (q) => typeof q.queryKey[0] === 'string' && MENU_QUERY_PREFIXES.includes(q.queryKey[0]),
      })
      onApplied()
      setStep('done')
    } catch (err) {
      setError(apiErrorMessage(err, t('common.error')))
    } finally {
      setApplying(false)
    }
  }

  const stepNumber = { choose: 1, pick: 2, review: 3, done: 3 }[step]

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<BookOpen className="h-4 w-4" />}
        onClick={show}
        disabled={!branchId}
        title={branchId ? undefined : t('ownerTemplates.noBranch')}
        data-testid="menu-templates-button"
      >
        {t('ownerTemplates.button')}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={menu && step !== 'choose' ? menu.name : t('ownerTemplates.title')}
        description={step === 'choose' ? t('ownerTemplates.description') : undefined}
        size="lg"
      >
        <div className="space-y-4" data-testid="menu-templates-dialog">
          <ol className="flex items-center gap-2 text-xs text-[var(--fg-muted)]" aria-label={t('ownerTemplates.steps')}>
            {(['stepChoose', 'stepPick', 'stepReview'] as const).map((key, i) => (
              <li key={key} className="flex items-center gap-2" aria-current={stepNumber === i + 1 ? 'step' : undefined}>
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full border text-xs ${
                    stepNumber > i + 1
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : stepNumber === i + 1
                        ? 'border-[var(--accent)] text-[var(--accent-text)]'
                        : 'border-[var(--border)]'
                  }`}
                >
                  {stepNumber > i + 1 ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
                </span>
                <span className={stepNumber === i + 1 ? 'font-medium text-[var(--fg)]' : ''}>{t(`ownerTemplates.${key}`)}</span>
                {i < 2 && <span aria-hidden="true">·</span>}
              </li>
            ))}
          </ol>

          {error && <ErrorBox message={error} onRetry={step === 'choose' && templates === null ? load : undefined} />}

          {step === 'choose' && (
            <div className="space-y-3">
              {templates === null && !error && <p className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>}
              {templates?.length === 0 && <p className="py-6 text-center text-sm text-[var(--fg-muted)]">{t('ownerTemplates.empty')}</p>}
              {templates?.map((tpl) => (
                <Card key={tpl.id} padding="sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[var(--fg)]">{tpl.name}</p>
                      {tpl.description && <p className="text-sm text-[var(--fg-muted)]">{tpl.description}</p>}
                      <p className="mt-1 text-xs text-[var(--fg-muted)]">
                        {t('templates.categories', { count: tpl.categories.length })} · {t('templates.items', { count: tpl.item_count })} ·{' '}
                        {t('ownerTemplates.newCount', { count: tpl.new_item_count })}
                      </p>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--fg-muted)]">{tpl.categories.map((c) => c.name).join(' · ')}</p>
                    </div>
                    <Button size="sm" rightIcon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />} onClick={() => choose(tpl)} disabled={tpl.item_count === 0}>
                      {t('ownerTemplates.choose')}
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {step === 'pick' && menu && (
            <>
              <p className="text-sm text-[var(--fg-muted)]">{t('ownerTemplates.pickHint')}</p>
              <div className="max-h-[50vh] space-y-3 overflow-y-auto">
                {menu.categories.map((section) => {
                  const ids = section.items.filter((i) => !i.already_added).map((i) => i.id)
                  const all = ids.length > 0 && ids.every((id) => selected.has(id))
                  const some = !all && ids.some((id) => selected.has(id))
                  return (
                    <fieldset key={section.id} className="rounded-xl border border-[var(--border)] p-3">
                      <legend className="px-1">
                        <label className="inline-flex min-h-[36px] items-center gap-2 font-medium text-[var(--fg)]">
                          <input
                            type="checkbox"
                            checked={all}
                            disabled={ids.length === 0}
                            ref={(el) => {
                              if (el) el.indeterminate = some
                            }}
                            onChange={() => setMany(ids, !all)}
                            aria-label={t('templates.wholeSection', { name: section.name })}
                          />
                          {section.name}
                        </label>
                      </legend>
                      <ul className="divide-y divide-[var(--border)]">
                        {section.items.map((item) => (
                          <li key={item.id} className={`flex items-center gap-3 py-2 ${item.already_added ? 'opacity-60' : ''}`}>
                            <input
                              type="checkbox"
                              className="h-4 w-4 shrink-0"
                              aria-label={item.name}
                              checked={item.already_added || selected.has(item.id)}
                              disabled={item.already_added}
                              onChange={() => setMany([item.id], !selected.has(item.id))}
                            />
                            {item.image_url && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={resolveMediaUrl(item.image_url)} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" loading="lazy" />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-[var(--fg)]">
                                {item.name}
                                {item.already_added && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-subtle)] px-2 py-0.5 text-xs text-[var(--success-text)]">
                                    <Check className="h-3 w-3" aria-hidden="true" />
                                    {t('catalogPicker.added')}
                                  </span>
                                )}
                              </p>
                              {(item.tags?.length || item.extra_groups?.length) ? (
                                <p className="text-xs text-[var(--fg-muted)]">{[...(item.tags ?? []), ...(item.extra_groups ?? [])].join(' · ')}</p>
                              ) : null}
                            </div>
                            {!item.already_added && (
                              <div className="w-32 shrink-0">
                                <Input
                                  aria-label={t('catalogPicker.priceFor', { name: item.name })}
                                  type="number"
                                  min={0}
                                  inputMode="decimal"
                                  value={prices[item.id] ?? ''}
                                  onChange={(e) => {
                                    setPrices((p) => ({ ...p, [item.id]: e.target.value }))
                                    if (!selected.has(item.id)) setMany([item.id], true)
                                  }}
                                />
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </fieldset>
                  )
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="secondary" leftIcon={<ArrowLeft className="h-4 w-4 rtl:rotate-180" />} onClick={() => setStep('choose')}>
                  {t('ownerTemplates.back')}
                </Button>
                <Button rightIcon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />} disabled={picked.length === 0} onClick={() => setStep('review')}>
                  {t('ownerTemplates.next', { count: picked.length })}
                </Button>
              </div>
            </>
          )}

          {step === 'review' && menu && (
            <>
              <p className="rounded-xl bg-[var(--accent-subtle)] p-3 text-sm text-[var(--fg)]" role="status">
                {t('ownerTemplates.summary', { items: picked.length, sections: chosenSections.length, branches: targetBranchCount })}
              </p>
              <div className="max-h-[40vh] space-y-2 overflow-y-auto">
                {chosenSections.map((section) => (
                  <div key={section.id}>
                    <p className="text-sm font-medium text-[var(--fg)]">{section.name}</p>
                    <ul className="ms-4 list-disc text-sm text-[var(--fg-muted)]">
                      {section.items.map((item) => (
                        <li key={item.id}>
                          {item.name} — {Number(prices[item.id] ?? 0).toLocaleString(locale)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              {branches.length > 1 && (
                <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-[var(--fg)]">
                  <input type="checkbox" checked={allBranches} onChange={(e) => setAllBranches(e.target.checked)} />
                  {t('catalogPicker.allBranches', { count: branches.length })}
                </label>
              )}
              <p className="text-xs text-[var(--fg-muted)]">{t('ownerTemplates.reviewHint')}</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="secondary" leftIcon={<ArrowLeft className="h-4 w-4 rtl:rotate-180" />} onClick={() => setStep('pick')}>
                  {t('ownerTemplates.back')}
                </Button>
                <Button loading={applying} onClick={apply}>
                  {t('ownerTemplates.apply')}
                </Button>
              </div>
            </>
          )}

          {step === 'done' && (
            <>
              {result && (
                <div role="status" className="rounded-xl bg-[var(--success-subtle)] p-3 text-sm text-[var(--success-text)]">
                  {result}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={show}>
                  {t('ownerTemplates.another')}
                </Button>
                <Button onClick={() => setOpen(false)}>{t('catalogPicker.close')}</Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </>
  )
}
