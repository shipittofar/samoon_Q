'use client'

/**
 * Review a menu scan: the photos beside the items the AI read from them.
 * Everything can be edited (names, prices, sizes, categories, what to add or
 * skip) before "Add to menu"; nothing reaches the menu until then. New items
 * are added hidden unless "show right away" is ticked.
 */
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2, Plus, RotateCcw, Trash2, ZoomIn } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ErrorLine, Notice } from '@/components/menu/MenuScanButton'
import { HiddenScanItems, refreshMenuLists } from '@/components/menu/HiddenScanItems'
import { useIsBranchReady, useSelectedBranch } from '@/hooks'
import { ImageViewer } from '@/components/ui/ImageViewer'
import { formatIngredients, parseIngredients } from '@/lib/ingredients'
import { PictureGrid } from '@/components/menu/PictureSuggestions'
import { TranslationFields } from '@/components/menu/TranslationFields'
import {
  menuScanService,
  scanError,
  type DraftCategory,
  type DraftItem,
  type DraftMissing,
  type DraftPicture,
  type DraftSize,
  type DraftTagOption,
  type MenuScan,
  type ScanAction,
  type ScanDraft,
} from '@/services/menu-scan.service'

const inputClass =
  'w-full rounded-lg border border-[var(--border-input)] bg-[var(--bg)] px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-border)]'

let newKey = 0
const freshKey = (prefix: string) => `${prefix}n${Date.now().toString(36)}${(newKey++).toString(36)}`

export default function MenuScanReviewPage() {
  const t = useTranslations('menuScan')
  const { id } = useParams<{ id: string }>()
  const branch = useSelectedBranch()
  const branchId = useIsBranchReady() ? branch?.id ?? '' : ''

  const query = useQuery({
    queryKey: ['menu-scan', branchId, id],
    queryFn: () => menuScanService.get(branchId, id),
    enabled: Boolean(branchId && id),
    // The editor keeps unsaved edits locally; refetch only on purpose.
    refetchOnWindowFocus: false,
    refetchInterval: (q) => {
      const s = q.state.data?.status
      return s === 'queued' || s === 'reading' ? 3000 : false
    },
  })
  const scan = query.data

  if (!branchId || query.isLoading) {
    return <Centered><Loader2 className="h-6 w-6 animate-spin" aria-label={t('loading')} /></Centered>
  }
  if (query.isError || !scan) {
    return (
      <Centered>
        <p className="mb-3">{t('notFound')}</p>
        <Link href="/console/menu" className="text-[var(--accent-text)] underline">{t('backToMenu')}</Link>
      </Centered>
    )
  }
  return (
    <div className="pb-28">
      <div className="mb-4 flex items-center gap-3">
        <Link href="/console/menu" className="rounded-lg p-2 hover:bg-[var(--bg-secondary)]" aria-label={t('backToMenu')}>
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">{t('reviewTitle')}</h1>
          <p className="text-sm text-[var(--fg-muted)]">
            {t(`status.${scan.status}`)} · {t('photos', { count: scan.pagesCount })}
          </p>
        </div>
      </div>
      {(scan.status === 'queued' || scan.status === 'reading') && <Reading />}
      {scan.status === 'failed' && <Failed scan={scan} branchId={branchId} onChange={() => void query.refetch()} />}
      {scan.status === 'discarded' && <Notice tone="info">{t('discardedNote')}</Notice>}
      {scan.status === 'applied' && <Applied scan={scan} branchId={branchId} />}
      {scan.status === 'ready' && <Editor key={`${scan.id}-${scan.draftVersion}`} scan={scan} branchId={branchId} onChange={() => void query.refetch()} />}
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-[40vh] flex-col items-center justify-center text-center">{children}</div>
}

function Reading() {
  const t = useTranslations('menuScan')
  return (
    <div className="rounded-2xl border border-[var(--border)] p-8 text-center" role="status">
      <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-[var(--accent-text)]" />
      <p className="font-medium">{t('readingTitle')}</p>
      <p className="mt-1 text-sm text-[var(--fg-muted)]">{t('readingHint')}</p>
    </div>
  )
}

function Failed({ scan, branchId, onChange }: { scan: MenuScan; branchId: string; onChange: () => void }) {
  const t = useTranslations('menuScan')
  const [busy, setBusy] = useState(false)
  const known = [
    'not_a_menu', 'nothing_found', 'bad_photo', 'refused', 'too_long', 'bad_json', 'no_provider', 'provider_unavailable',
    'internal_error', 'bad_file', 'link_failed', 'link_login', 'link_empty', 'link_blocked', 'link_invalid',
    'too_long_audio', 'audio_longer', 'no_price',
  ]
  return (
    <div className="space-y-3">
      <Notice tone="error">{known.includes(scan.errorCode) ? t(`failure.${scan.errorCode}`) : t('failure.generic')}</Notice>
      {scan.refunded && <Notice tone="info">{t('refunded')}</Notice>}
      <div className="flex gap-2">
        {scan.canRetry && (
          <Button
            leftIcon={<RotateCcw className="h-4 w-4" />}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await menuScanService.retry(branchId, scan.id)
              } finally {
                setBusy(false)
                onChange()
              }
            }}
          >
            {t('retry')}
          </Button>
        )}
        <Link href="/console/menu" className="inline-flex items-center rounded-lg px-3 py-2 text-sm text-[var(--accent-text)] hover:underline">
          {t('backToMenu')}
        </Link>
      </div>
    </div>
  )
}

function Applied({ scan, branchId }: { scan: MenuScan; branchId: string }) {
  const t = useTranslations('menuScan')
  const r = scan.applyResult
  return (
    <div className="space-y-3">
      <Notice tone="info">
        {t('appliedSummary', { created: r.created ?? 0, updated: r.updated ?? 0, skipped: r.skipped ?? 0 })}
      </Notice>
      {(r.hidden ?? 0) > 0 && <Notice tone="info">{t('appliedHiddenMissing', { count: r.hidden ?? 0 })}</Notice>}
      {(r.new_tags ?? 0) > 0 && <Notice tone="info">{t('appliedNewTags', { count: r.new_tags ?? 0 })}</Notice>}
      {(r.pictures ?? 0) > 0 && <Notice tone="info">{t('appliedPictures', { count: r.pictures ?? 0 })}</Notice>}
      {!r.visible && (r.created ?? 0) > 0 && <HiddenScanItems branchId={branchId} scanId={scan.id} />}
      <Link href="/console/menu" className="inline-flex text-[var(--accent-text)] underline">{t('backToMenu')}</Link>
    </div>
  )
}

// ── Editor ───────────────────────────────────────────────────────────────────

function Editor({ scan, branchId, onChange }: { scan: MenuScan; branchId: string; onChange: () => void }) {
  const t = useTranslations('menuScan')
  const locale = useLocale()
  const queryClient = useQueryClient()
  const [viewerOpen, setViewerOpen] = useState(false)
  const [draft, setDraft] = useState<ScanDraft>(scan.draft as ScanDraft)
  const [version, setVersion] = useState(scan.draftVersion)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<'' | 'save' | 'apply' | 'discard'>('')
  const [error, setError] = useState<{ code: string; detail: string } | null>(null)
  const [problemKeys, setProblemKeys] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [visible, setVisible] = useState(false)
  const [applied, setApplied] = useState<MenuScan | null>(null)
  const [pictureUrls, setPictureUrls] = useState<Record<string, string | null>>(scan.pictures ?? {})

  const change = useCallback((next: ScanDraft) => {
    setDraft(next)
    setDirty(true)
  }, [])
  const updateItem = (key: string, patch: Partial<DraftItem>) =>
    change({ ...draft, items: draft.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) })
  const updateCategory = (key: string, patch: Partial<DraftCategory>) =>
    change({ ...draft, categories: draft.categories.map((c) => (c.key === key ? { ...c, ...patch } : c)) })

  const save = async (): Promise<{ draft: ScanDraft; version: number } | null> => {
    setBusy('save')
    setError(null)
    try {
      const res = await menuScanService.save(branchId, scan.id, draft, version)
      setDraft(res.draft as ScanDraft)
      if (res.pictures) setPictureUrls(res.pictures)
      setVersion(res.draftVersion)
      setDirty(false)
      return { draft: res.draft as ScanDraft, version: res.draftVersion }
    } catch (e) {
      const err = scanError(e)
      setError(err.status === 409 ? { code: 'conflict', detail: '' } : err)
      return null
    } finally {
      setBusy('')
    }
  }

  const apply = async () => {
    let v = version
    if (dirty) {
      const saved = await save()
      if (!saved) return
      v = saved.version
    }
    setBusy('apply')
    setError(null)
    try {
      setApplied(await menuScanService.apply(branchId, scan.id, v, visible))
      refreshMenuLists(queryClient)
      onChange()
    } catch (e) {
      const err = scanError(e)
      setError(err.status === 409 ? { code: 'conflict', detail: '' } : err)
      setProblemKeys(new Set((err.problems ?? []).map((p) => p.key)))
    } finally {
      setBusy('')
    }
  }

  const discard = async () => {
    if (!window.confirm(t('discardConfirm'))) return
    setBusy('discard')
    try {
      await menuScanService.discard(branchId, scan.id)
      onChange()
    } catch (e) {
      setError(scanError(e))
    } finally {
      setBusy('')
    }
  }

  const summary = useMemo(() => {
    const included = draft.items.filter((i) => i.include && i.action !== 'skip')
    return {
      create: included.filter((i) => i.action === 'create').length,
      update: included.filter((i) => i.action === 'update_price').length,
      warnings: included.filter((i) => i.warnings.length).length,
      hide: (draft.missing ?? []).filter((m) => m.hide).length,
      pictures: included.filter((i) => i.picture?.accept).length,
    }
  }, [draft])
  const offered = draft.items.filter((i) => i.picture && i.include && i.action !== 'skip')
  // "Accept" for all at once only takes pictures of that very item; one that
  // merely suits the category is for a person to pick.
  const exact = offered.filter((i) => isExactPicture(i.picture))
  const acceptExact = () =>
    change({ ...draft, items: draft.items.map((i) => (i.picture && isExactPicture(i.picture) ? { ...i, picture: { ...i.picture, accept: true } } : i)) })
  const acceptNone = () =>
    change({ ...draft, items: draft.items.map((i) => (i.picture ? { ...i, picture: { ...i.picture, accept: false } } : i)) })
  const setMissing = (id: string, hide: boolean) =>
    change({ ...draft, missing: (draft.missing ?? []).map((m) => (m.id === id ? { ...m, hide } : m)) })

  if (applied) return <Applied scan={applied} branchId={branchId} />
  const pages = scan.pages ?? []
  const current = pages.find((p) => p.page === page) ?? pages[0]
  const photos = pages.filter((p) => p.url)

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <aside className="lg:sticky lg:top-4 lg:self-start">
        {scan.source && scan.source !== 'photos' && scan.source !== 'pdf' ? (
          <SourcePanel scan={scan} />
        ) : (
        <>
        {pages.length > 1 && (
          <div className="mb-2 flex flex-wrap gap-1" role="tablist" aria-label={t('photosLabel')}>
            {pages.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={p.page === (current?.page ?? 1)}
                onClick={() => setPage(p.page)}
                className={`rounded-lg px-3 py-1 text-sm ${p.page === (current?.page ?? 1) ? 'bg-[var(--accent-subtle)] text-[var(--accent-text)]' : 'hover:bg-[var(--bg-secondary)]'}`}
              >
                {t('pageN', { n: p.page })}
              </button>
            ))}
          </div>
        )}
        {current?.url ? (
          <button
            type="button"
            onClick={() => setViewerOpen(true)}
            aria-label={t('zoomPhoto', { n: current.page })}
            className="relative block w-full cursor-zoom-in overflow-hidden rounded-xl border border-[var(--border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current.url} alt={t('pageN', { n: current.page })} className="max-h-[75vh] w-full object-contain bg-[var(--bg-secondary)]" />
            <span className="absolute bottom-2 end-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--card)]/90 px-3 py-1.5 text-xs font-medium text-[var(--fg)] shadow">
              <ZoomIn className="h-4 w-4" aria-hidden="true" /> {t('zoomHint')}
            </span>
          </button>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--fg-muted)]">{t('noPhoto')}</div>
        )}
        <ImageViewer
          open={viewerOpen}
          images={photos.map((p) => ({ url: p.url as string, alt: t('pageN', { n: p.page }) }))}
          index={Math.max(0, photos.findIndex((p) => p.page === current?.page))}
          onIndexChange={(i) => setPage(photos[i].page)}
          onClose={() => setViewerOpen(false)}
        />
        </>
        )}
      </aside>

      <section className="space-y-4">
        {draft.notices.map((n) => (
          <Notice key={n} tone="warn">{t(`notices.${n}`)}</Notice>
        ))}
        {draft.notes.length > 0 && (
          <Notice tone="info">
            <p className="font-medium">{t('aiNotes')}</p>
            <ul className="list-disc ps-5">{draft.notes.map((n, i) => <li key={i} dir="auto">{noteText(n, locale)}</li>)}</ul>
          </Notice>
        )}

        {offered.length > 0 && (
          <Notice tone="info">
            <span className="flex flex-wrap items-center gap-2">
              {t('picturesOffered', { count: offered.length })}
              <span className="ms-auto flex gap-3">
                {exact.length > 0 && (
                  <button type="button" className="underline" onClick={acceptExact}>{t('picturesAcceptExact', { count: exact.length })}</button>
                )}
                <button type="button" className="underline" onClick={acceptNone}>{t('picturesNone')}</button>
              </span>
            </span>
          </Notice>
        )}

        {draft.categories.map((category) => (
          <CategoryBlock
            key={category.key}
            category={category}
            items={draft.items.filter((i) => i.category === category.key)}
            categories={draft.categories}
            problemKeys={problemKeys}
            currency={draft.currency}
            tagOptions={draft.tag_options ?? []}
            pictureUrls={pictureUrls}
            onCategory={(patch) => updateCategory(category.key, patch)}
            onItem={updateItem}
            onFocusItem={(item) => setPage(item.page)}
            onAddItem={() =>
              change({
                ...draft,
                items: [...draft.items, {
                  key: freshKey('i'), include: true, category: category.key, name: '', description: '', price: null,
                  price_text: '', sizes: [], page, unclear: false, match: null, action: 'create', action_by_user: false,
                  warnings: ['no_name', 'no_price'], translations: {}, tags: [],
                }],
              })
            }
            onRemoveItem={(key) => change({ ...draft, items: draft.items.filter((i) => i.key !== key) })}
          />
        ))}
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => change({ ...draft, categories: [...draft.categories, { key: freshKey('c'), name: '', description: '', match: null }] })}
        >
          {t('addCategory')}
        </Button>
        {(draft.missing ?? []).length > 0 && <MissingBlock missing={draft.missing ?? []} onHide={setMissing} />}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <p className="text-sm text-[var(--fg-muted)] me-auto">
            {t('summaryLine', summary)}
            {summary.hide > 0 && <> · {t('hideLine', { count: summary.hide })}</>}
            {summary.pictures > 0 && <> · {t('picturesLine', { count: summary.pictures })}</>}
          </p>
          {error && <div className="w-full"><ErrorLine error={error} /></div>}
          {error?.code === 'conflict' && (
            <Button variant="secondary" size="sm" onClick={onChange}>{t('reload')}</Button>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
            {t('showNow')}
          </label>
          <Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={discard} disabled={!!busy}>
            {t('discard')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void save()} disabled={!dirty || !!busy}>
            {busy === 'save' ? t('saving') : dirty ? t('save') : t('saved')}
          </Button>
          <Button size="sm" onClick={apply} disabled={!!busy || summary.create + summary.update === 0}>
            {busy === 'apply' ? t('applying') : t('apply')}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** A remark in the reader's language, or in whichever one it has. */
function noteText(note: string | Record<string, string>, locale: string): string {
  return typeof note === 'string' ? note : note[locale] ?? note.en ?? Object.values(note)[0] ?? ''
}

function CategoryBlock({
  category, items, categories, problemKeys, currency, tagOptions, pictureUrls, onCategory, onItem, onFocusItem, onAddItem,
  onRemoveItem,
}: {
  category: DraftCategory
  items: DraftItem[]
  categories: DraftCategory[]
  problemKeys: Set<string>
  currency: string
  tagOptions: DraftTagOption[]
  pictureUrls: Record<string, string | null>
  onCategory: (patch: Partial<DraftCategory>) => void
  onItem: (key: string, patch: Partial<DraftItem>) => void
  onFocusItem: (item: DraftItem) => void
  onAddItem: () => void
  onRemoveItem: (key: string) => void
}) {
  const t = useTranslations('menuScan')
  const translated = Object.entries(category.translations ?? {}).filter(([, v]) => v.name?.trim())
  return (
    <div className="rounded-2xl border border-[var(--border)]">
      <div className="flex items-center gap-2 border-b border-[var(--border)] p-3">
        <input
          className={`${inputClass} font-medium`}
          value={category.name}
          dir="auto"
          placeholder={t('categoryName')}
          aria-label={t('categoryName')}
          onChange={(e) => onCategory({ name: e.target.value })}
        />
        <span className="shrink-0 text-xs text-[var(--fg-muted)]">
          {category.match ? t('categoryExists') : t('categoryNew')}
        </span>
      </div>
      <details className="border-b border-[var(--border)]">
        <summary className="cursor-pointer px-3 py-2 text-xs text-[var(--fg-muted)]">
          <span className="font-medium text-[var(--accent-text)]">{t('categoryTranslations')}</span>{' '}
          {translated.map(([code, v]) => (
            <span key={code} className="ms-2" dir="auto">{code.toUpperCase()} {v.name}</span>
          ))}
        </summary>
        <div className="px-3 pb-3">
          <TranslationFields
            value={category.translations ?? {}}
            onChange={(translations) => onCategory({ translations })}
            hint={category.match ? t('categoryTranslationsHint') : undefined}
          />
        </div>
      </details>
      <ul className="divide-y divide-[var(--border)]">
        {items.map((item) => (
          <ItemRow
            key={item.key}
            item={item}
            categories={categories}
            problem={problemKeys.has(item.key)}
            currency={currency}
            tagOptions={tagOptions}
            pictureUrls={pictureUrls}
            onChange={(patch) => onItem(item.key, patch)}
            onFocus={() => onFocusItem(item)}
            onRemove={() => onRemoveItem(item.key)}
          />
        ))}
      </ul>
      <div className="p-2">
        <Button variant="ghost" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={onAddItem}>{t('addItem')}</Button>
      </div>
    </div>
  )
}

function ItemRow({
  item, categories, problem, currency, tagOptions, pictureUrls, onChange, onFocus, onRemove,
}: {
  item: DraftItem
  categories: DraftCategory[]
  problem: boolean
  currency: string
  tagOptions: DraftTagOption[]
  pictureUrls: Record<string, string | null>
  onChange: (patch: Partial<DraftItem>) => void
  onFocus: () => void
  onRemove: () => void
}) {
  const t = useTranslations('menuScan')
  const [open, setOpen] = useState(false)
  const off = !item.include || item.action === 'skip'
  const setSizes = (sizes: DraftSize[]) => onChange({ sizes })
  useEffect(() => {
    if (problem) setOpen(true)
  }, [problem])

  return (
    <li className={`p-3 ${problem ? 'bg-[var(--danger-subtle)]' : ''} ${off ? 'opacity-60' : ''}`} onFocusCapture={onFocus}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="checkbox"
          checked={item.include}
          aria-label={t('include')}
          onChange={(e) => onChange({ include: e.target.checked })}
        />
        <input
          className={`${inputClass} min-w-[10rem] flex-1`}
          value={item.name}
          dir="auto"
          placeholder={t('itemName')}
          aria-label={t('itemName')}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        {item.sizes.length < 2 && (
          <input
            className={`${inputClass} w-32 tabular-nums`}
            value={item.price ?? ''}
            inputMode="decimal"
            placeholder={t('price')}
            aria-label={`${t('price')} (${currency})`}
            onChange={(e) => onChange({ price: e.target.value || null })}
          />
        )}
        {item.match && (
          <select
            className={`${inputClass} w-auto`}
            value={item.action}
            aria-label={t('actionLabel')}
            onChange={(e) => onChange({ action: e.target.value as ScanAction, action_by_user: true })}
          >
            <option value="update_price">{t('actions.update_price')}</option>
            <option value="skip">{t('actions.skip')}</option>
            <option value="create">{t('actions.create')}</option>
          </select>
        )}
        <button type="button" className="text-xs text-[var(--accent-text)] hover:underline" onClick={() => setOpen((v) => !v)}>
          {open ? t('less') : t('more')}
        </button>
      </div>
      {item.match && (
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          {t('onMenu', { name: item.match.name, price: item.match.price ?? '—' })}
        </p>
      )}
      {item.picture && !off && (
        <PictureChoice
          picture={item.picture}
          options={item.picture_options ?? []}
          urls={pictureUrls}
          replaces={Boolean(item.match?.image)}
          onChange={(picture) => onChange({ picture })}
        />
      )}
      {(item.ingredients ?? []).length > 0 && (
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          {t('ingredients')}: <span dir="auto">{formatIngredients(item.ingredients)}</span>
        </p>
      )}
      {(item.tags ?? []).length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {(item.tags ?? []).map((key) => {
            const tag = tagOptions.find((o) => o.key === key)
            return tag ? (
              <span key={key} className="rounded-full bg-[var(--accent-subtle)] px-2 py-0.5 text-xs text-[var(--accent-text)]">
                {tag.icon} {tag.name}
              </span>
            ) : null
          })}
        </div>
      )}
      {item.warnings.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {item.warnings.map((w) => (
            <span key={w} className="rounded-full bg-[var(--warning-subtle)] px-2 py-0.5 text-xs text-[var(--warning-text)]">
              {t(`warnings.${w}`)}
            </span>
          ))}
        </div>
      )}
      {open && (
        <div className="mt-3 space-y-3">
          <textarea
            className={inputClass}
            rows={2}
            dir="auto"
            value={item.description}
            placeholder={t('description')}
            aria-label={t('description')}
            onChange={(e) => onChange({ description: e.target.value })}
          />
          <IngredientsField value={item.ingredients ?? []} onChange={(ingredients) => onChange({ ingredients })} />
          {tagOptions.length > 0 && (
            <TagPicker
              options={tagOptions}
              selected={item.tags ?? []}
              onChange={(tags) => onChange({ tags })}
            />
          )}
          <TranslationFields value={item.translations ?? {}} onChange={(translations) => onChange({ translations })} />
          {categories.length > 1 && (
            <label className="block text-sm">
              <span className="text-[var(--fg-muted)]">{t('moveTo')}</span>
              <select className={`${inputClass} mt-1`} value={item.category} onChange={(e) => onChange({ category: e.target.value })}>
                {categories.map((c) => <option key={c.key} value={c.key}>{c.name || t('categoryName')}</option>)}
              </select>
            </label>
          )}
          <div>
            <p className="text-sm text-[var(--fg-muted)]">{t('sizes')}</p>
            <p className="text-xs text-[var(--fg-muted)]">{t('sizesHint')}</p>
            <ul className="mt-2 space-y-2">
              {item.sizes.map((size, i) => (
                <li key={i} className="flex items-center gap-2">
                  <input
                    className={`${inputClass} flex-1`}
                    value={size.name}
                    dir="auto"
                    placeholder={t('sizeName')}
                    aria-label={t('sizeName')}
                    onChange={(e) => setSizes(item.sizes.map((s, j) => (j === i ? { ...s, name: e.target.value } : s)))}
                  />
                  <input
                    className={`${inputClass} w-32 tabular-nums`}
                    value={size.price ?? ''}
                    inputMode="decimal"
                    placeholder={t('price')}
                    aria-label={t('price')}
                    onChange={(e) => setSizes(item.sizes.map((s, j) => (j === i ? { ...s, price: e.target.value || null } : s)))}
                  />
                  <button type="button" aria-label={t('removeSize')} onClick={() => setSizes(item.sizes.filter((_, j) => j !== i))} className="p-1 text-[var(--fg-muted)]">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() =>
                setSizes(item.sizes.length ? [...item.sizes, { name: '', price: null }] : [{ name: '', price: item.price }, { name: '', price: null }])
              }
            >
              {t('addSize')}
            </Button>
          </div>
          <div className="flex justify-between text-xs text-[var(--fg-muted)]">
            <span>{item.price_text ? t('printed', { text: item.price_text }) : ''} · {t('pageN', { n: item.page })}</span>
            <button type="button" className="text-[var(--danger-text)] hover:underline" onClick={onRemove}>{t('removeItem')}</button>
          </div>
        </div>
      )}
    </li>
  )
}

/** Typed as one line; kept as text while typing so a comma does not vanish under the cursor. */
function IngredientsField({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const t = useTranslations('menuScan')
  const [text, setText] = useState(() => formatIngredients(value))
  return (
    <label className="block text-sm text-[var(--fg-muted)]">
      {t('ingredients')}
      <input
        className={`${inputClass} mt-1 text-[var(--fg)]`}
        dir="auto"
        value={text}
        placeholder={t('ingredientsPlaceholder')}
        onChange={(e) => {
          setText(e.target.value)
          onChange(parseIngredients(e.target.value))
        }}
      />
    </label>
  )
}

function TagPicker({
  options, selected, onChange,
}: {
  options: DraftTagOption[]
  selected: string[]
  onChange: (tags: string[]) => void
}) {
  const t = useTranslations('menuScan')
  return (
    <fieldset>
      <legend className="text-sm text-[var(--fg-muted)]">{t('tags')}</legend>
      <p className="text-xs text-[var(--fg-muted)]">{t('tagsHint')}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = selected.includes(o.key)
          return (
            <button
              key={o.key}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? selected.filter((k) => k !== o.key) : [...selected, o.key])}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                on
                  ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
                  : 'border-[var(--border)] hover:bg-[var(--bg-secondary)]'
              }`}
            >
              {o.icon} {o.name}
              {o.standard && <span className="ms-1 text-[var(--fg-muted)]">({t('tagNew')})</span>}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function MissingBlock({ missing, onHide }: { missing: DraftMissing[]; onHide: (id: string, hide: boolean) => void }) {
  const t = useTranslations('menuScan')
  return (
    <div className="rounded-2xl border border-[var(--border)]">
      <div className="border-b border-[var(--border)] p-3">
        <p className="font-medium">{t('missingTitle', { count: missing.length })}</p>
        <p className="text-sm text-[var(--fg-muted)]">{t('missingHint')}</p>
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {missing.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
            <span className="min-w-0 flex-1" dir="auto">
              {m.name}
              <span className="ms-2 text-xs text-[var(--fg-muted)]">{m.category}{m.price ? ` · ${m.price}` : ''}</span>
            </span>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={m.hide} onChange={(e) => onHide(m.id, e.target.checked)} />
              {t('missingHide')}
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Cut from the menu photo itself, or a ready-made picture with the item's own name. */
function isExactPicture(picture?: DraftPicture | null): boolean {
  return Boolean(picture && (picture.source === 'photo' || !picture.reason || picture.reason === 'name'))
}

function PictureChoice({
  picture, options, urls, replaces, onChange,
}: {
  picture: DraftPicture
  options: Omit<DraftPicture, 'accept'>[]
  urls: Record<string, string | null>
  replaces: boolean
  onChange: (picture: DraftPicture) => void
}) {
  const t = useTranslations('menuScan')
  const tPictures = useTranslations('menuPictures')
  const url = urls[picture.asset]
  const why = picture.reason && picture.reason !== 'name' ? tPictures(`reasons.${picture.reason}`) : ''
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-[var(--bg-secondary)] p-2 text-sm">
      <label className="flex items-center gap-3">
        {url ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={url} alt="" className="h-14 w-14 shrink-0 rounded-md object-cover" />
        ) : (
          <span className="h-14 w-14 shrink-0 rounded-md bg-[var(--bg)]" aria-hidden />
        )}
        <span className="min-w-0 flex-1">
          <span className="block">{picture.source === 'photo' ? t('pictureFromPhoto') : t('pictureFromLibrary')}</span>
          {picture.name && (
            <span className="block truncate text-xs text-[var(--fg-muted)]" dir="auto">{[picture.name, why].filter(Boolean).join(' · ')}</span>
          )}
          {replaces && <span className="block text-xs text-[var(--fg-muted)]">{t('pictureReplaces')}</span>}
        </span>
        <input type="checkbox" checked={picture.accept} onChange={(e) => onChange({ ...picture, accept: e.target.checked })} />
        <span>{t('pictureAccept')}</span>
      </label>
      {options.length > 1 && (
        <details>
          <summary className="cursor-pointer text-xs text-[var(--accent-text)]">{t('pictureOthers', { count: options.length - 1 })}</summary>
          <PictureGrid
            className="mt-2 overflow-x-auto"
            pictures={options.map((o) => ({ asset: o.asset, url: urls[o.asset] ?? null, name: o.name ?? t('pictureFromPhoto'), reason: o.reason }))}
            selected={picture.asset}
            onPick={(asset) => onChange({ ...options.find((o) => o.asset === asset)!, accept: true })}
          />
        </details>
      )}
    </div>
  )
}

/** What the AI read for a text, Excel, link or voice scan. */
function SourcePanel({ scan }: { scan: MenuScan }) {
  const t = useTranslations('menuScan')
  return (
    <div className="rounded-xl border border-[var(--border)]">
      <div className="border-b border-[var(--border)] px-3 py-2 text-sm">
        <p className="font-medium">{t(`sources.${scan.source ?? 'text'}`)}</p>
        {scan.sourceUrl && (
          <a href={scan.sourceUrl} target="_blank" rel="noreferrer noopener" className="block truncate text-xs text-[var(--accent-text)] underline" dir="ltr">
            {scan.sourceUrl}
          </a>
        )}
        {scan.source === 'voice' && scan.audioSeconds ? (
          <p className="text-xs text-[var(--fg-muted)]">{t('voiceHeard', { minutes: Math.ceil(scan.audioSeconds / 60) })}</p>
        ) : null}
      </div>
      <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words p-3 text-sm" dir="auto">
        {scan.sourceText || t('noSourceText')}
      </pre>
    </div>
  )
}
