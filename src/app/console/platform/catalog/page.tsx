'use client'

/**
 * Platform catalog — superusers build the ready-made categories, items, tags
 * and option groups that owners pick from ("Suggestions" on their menu pages).
 * Base text is Persian; English and Arabic are optional translations.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useBusinessTypeName, useBusinessTypeOptions } from '@/hooks/useBusinessTypes'
import { Pencil, Plus, Trash2, Download, FileUp } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Badge, Card } from '@/components/ui'
import { ErrorBox, PageHeader, selectClass } from '@/components/superadmin/shared'
import { ImageUploader } from '@/components/ImageUploader'
import { EMPTY_IMAGE_FIELD, type ImageFieldValue } from '@/components/ImageUploader/types'
import { uploadService } from '@/services/upload.service'
import { CatalogCsvDialog } from '@/components/superadmin/CatalogCsvDialog'
import { catalogCsvService, type CsvKind } from '@/services/catalog.service'
import { resolveMediaUrl } from '@/utils/media-url'
import { apiErrorMessage, type BusinessTypeValue } from '@/services/superadmin.service'
import {
  CATALOG_KINDS,
  CATALOG_TRANSLATION_LANGUAGES,
  catalogAdminService,
  type CatalogCategory,
  type CatalogEntryByKind,
  type CatalogExtraGroup,
  type CatalogItem,
  type CatalogKind,
  type CatalogTag,
} from '@/services/catalog.service'

type AnyEntry = CatalogEntryByKind[CatalogKind]
type Lists = { [K in CatalogKind]: CatalogEntryByKind[K][] }
const EMPTY_LISTS: Lists = { categories: [], items: [], tags: [], 'extra-groups': [] }

interface OptionDraft {
  name: string
  price: string
  en: string
  ar: string
}
interface Draft {
  name: string
  description: string
  en: { name: string; description: string }
  ar: { name: string; description: string }
  business_types: BusinessTypeValue[]
  is_active: boolean
  sort_order: string
  icon: string
  color: string
  selection_type: 'single' | 'multiple'
  required: boolean
  min_selection: string
  max_selection: string
  extras: OptionDraft[]
  category: string
  suggested_price: string
  calories: string
  preparation_time: string
  tags: string[]
  extra_groups: string[]
  image: ImageFieldValue
}

/** Kinds that carry a picture. */
const HAS_IMAGE = (kind: CatalogKind) => kind !== 'extra-groups'

const emptyDraft = (): Draft => ({
  name: '',
  description: '',
  en: { name: '', description: '' },
  ar: { name: '', description: '' },
  business_types: [],
  is_active: true,
  sort_order: '0',
  icon: '',
  color: '',
  selection_type: 'single',
  required: false,
  min_selection: '0',
  max_selection: '1',
  extras: [{ name: '', price: '0', en: '', ar: '' }],
  category: '',
  suggested_price: '0',
  calories: '',
  preparation_time: '',
  tags: [],
  extra_groups: [],
  image: EMPTY_IMAGE_FIELD,
})

function draftFrom(kind: CatalogKind, entry: AnyEntry): Draft {
  const d = emptyDraft()
  d.name = entry.name
  d.description = entry.description
  for (const lang of CATALOG_TRANSLATION_LANGUAGES) {
    d[lang] = { name: entry.translations?.[lang]?.name ?? '', description: entry.translations?.[lang]?.description ?? '' }
  }
  d.business_types = entry.business_types ?? []
  d.is_active = entry.is_active
  d.sort_order = String(entry.sort_order ?? 0)
  d.image = { ...EMPTY_IMAGE_FIELD, existingUrl: entry.image_url ?? '' }
  if (kind === 'tags') {
    const tag = entry as CatalogTag
    d.icon = tag.icon
    d.color = tag.color
  } else if (kind === 'extra-groups') {
    const g = entry as CatalogExtraGroup
    d.selection_type = g.selection_type
    d.required = g.required
    d.min_selection = String(g.min_selection)
    d.max_selection = String(g.max_selection)
    d.extras = g.extras.length
      ? g.extras.map((x) => ({ name: x.name, price: String(x.price), en: x.translations?.en?.name ?? '', ar: x.translations?.ar?.name ?? '' }))
      : d.extras
  } else if (kind === 'items') {
    const it = entry as CatalogItem
    d.category = it.category
    d.suggested_price = String(it.suggested_price)
    d.calories = it.calories == null ? '' : String(it.calories)
    d.preparation_time = it.preparation_time == null ? '' : String(it.preparation_time)
    d.tags = it.tags
    d.extra_groups = it.extra_groups
  }
  return d
}

const optionalInt = (v: string) => (v.trim() === '' ? null : Number(v))

function toBody(kind: CatalogKind, d: Draft): Record<string, unknown> {
  const translations: Record<string, { name?: string; description?: string }> = {}
  for (const lang of CATALOG_TRANSLATION_LANGUAGES) {
    const row = { name: d[lang].name.trim(), description: d[lang].description.trim() }
    if (row.name || row.description) translations[lang] = row
  }
  const body: Record<string, unknown> = {
    name: d.name.trim(),
    description: d.description.trim(),
    translations,
    business_types: d.business_types,
    is_active: d.is_active,
    sort_order: Number(d.sort_order) || 0,
  }
  if (kind === 'tags') Object.assign(body, { icon: d.icon.trim(), color: d.color.trim() })
  if (kind === 'extra-groups') {
    Object.assign(body, {
      selection_type: d.selection_type,
      required: d.required,
      min_selection: Number(d.min_selection) || 0,
      max_selection: d.selection_type === 'single' ? 1 : Number(d.max_selection) || 1,
      extras: d.extras
        .filter((x) => x.name.trim())
        .map((x) => {
          const tr: Record<string, { name: string }> = {}
          if (x.en.trim()) tr.en = { name: x.en.trim() }
          if (x.ar.trim()) tr.ar = { name: x.ar.trim() }
          return { name: x.name.trim(), price: x.price || '0', translations: tr }
        }),
    })
  }
  if (kind === 'items') {
    Object.assign(body, {
      category: d.category,
      suggested_price: d.suggested_price || '0',
      calories: optionalInt(d.calories),
      preparation_time: optionalInt(d.preparation_time),
      tags: d.tags,
      extra_groups: d.extra_groups,
    })
  }
  return body
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

function CheckList({ options, value, onChange, label }: { options: { id: string; name: string }[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-[var(--fg)]">{label}</legend>
      {options.length === 0 ? (
        <p className="text-xs text-[var(--fg-muted)]">—</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {options.map((o) => (
            <label key={o.id} className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm">
              <input type="checkbox" checked={value.includes(o.id)} onChange={() => onChange(toggle(value, o.id))} />
              {o.name}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  )
}

function EntryForm({ kind, draft, onChange, lists }: { kind: CatalogKind; draft: Draft; onChange: (d: Draft) => void; lists: Lists }) {
  const t = useTranslations('superadmin')
  const typeName = useBusinessTypeName()
  const typeOptions = useBusinessTypeOptions('all')
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => onChange({ ...draft, [key]: value })
  const setExtra = (i: number, patch: Partial<OptionDraft>) => set('extras', draft.extras.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label={t('catalog.nameFa')} value={draft.name} onChange={(e) => set('name', e.target.value)} required dir="rtl" />
        {kind === 'items' && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="catalog-category" className="text-sm font-medium text-[var(--fg)]">{t('catalog.category')}</label>
            <select id="catalog-category" className={selectClass} value={draft.category} onChange={(e) => set('category', e.target.value)}>
              <option value="">—</option>
              {lists.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      <Textarea label={t('catalog.descriptionFa')} value={draft.description} onChange={(e) => set('description', e.target.value)} rows={2} dir="rtl" />
      {HAS_IMAGE(kind) && (
        <ImageUploader
          id="catalog-image"
          label={t('catalog.image')}
          hint={t('catalog.imageHint')}
          value={draft.image}
          onChange={(image) => set('image', image)}
          purpose="catalog_image"
        />
      )}

      <details className="rounded-xl border border-[var(--border)] p-3" open={Boolean(draft.en.name || draft.ar.name)}>
        <summary className="cursor-pointer text-sm font-medium text-[var(--fg)]">{t('catalog.translations')}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Input label={t('catalog.nameEn')} dir="ltr" value={draft.en.name} onChange={(e) => set('en', { ...draft.en, name: e.target.value })} />
          <Input label={t('catalog.nameAr')} dir="rtl" value={draft.ar.name} onChange={(e) => set('ar', { ...draft.ar, name: e.target.value })} />
          <Textarea label={t('catalog.descriptionEn')} dir="ltr" rows={2} value={draft.en.description} onChange={(e) => set('en', { ...draft.en, description: e.target.value })} />
          <Textarea label={t('catalog.descriptionAr')} dir="rtl" rows={2} value={draft.ar.description} onChange={(e) => set('ar', { ...draft.ar, description: e.target.value })} />
        </div>
      </details>

      {kind === 'items' && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label={t('catalog.suggestedPrice')} type="number" min={0} inputMode="decimal" value={draft.suggested_price} onChange={(e) => set('suggested_price', e.target.value)} />
            <Input label={t('catalog.preparationTime')} type="number" min={0} value={draft.preparation_time} onChange={(e) => set('preparation_time', e.target.value)} />
            <Input label={t('catalog.calories')} type="number" min={0} value={draft.calories} onChange={(e) => set('calories', e.target.value)} />
          </div>
          <CheckList label={t('catalog.kinds.tags')} options={lists.tags} value={draft.tags} onChange={(v) => set('tags', v)} />
          <CheckList label={t('catalog.kinds.extra-groups')} options={lists['extra-groups']} value={draft.extra_groups} onChange={(v) => set('extra_groups', v)} />
        </>
      )}

      {kind === 'tags' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('catalog.icon')} value={draft.icon} maxLength={16} onChange={(e) => set('icon', e.target.value)} placeholder="🌱" />
          <Input label={t('catalog.color')} dir="ltr" value={draft.color} onChange={(e) => set('color', e.target.value)} placeholder="#2ecc71" />
        </div>
      )}

      {kind === 'extra-groups' && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="catalog-selection" className="text-sm font-medium text-[var(--fg)]">{t('catalog.selectionType')}</label>
              <select id="catalog-selection" className={selectClass} value={draft.selection_type} onChange={(e) => set('selection_type', e.target.value as Draft['selection_type'])}>
                <option value="single">{t('catalog.single')}</option>
                <option value="multiple">{t('catalog.multiple')}</option>
              </select>
            </div>
            <Input label={t('catalog.minSelection')} type="number" min={0} value={draft.min_selection} onChange={(e) => set('min_selection', e.target.value)} />
            <Input label={t('catalog.maxSelection')} type="number" min={1} value={draft.selection_type === 'single' ? '1' : draft.max_selection} disabled={draft.selection_type === 'single'} onChange={(e) => set('max_selection', e.target.value)} />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-[var(--fg)]">
            <input type="checkbox" checked={draft.required} onChange={(e) => set('required', e.target.checked)} />
            {t('catalog.required')}
          </label>
          <div className="space-y-2">
            <p className="text-sm font-medium text-[var(--fg)]">{t('catalog.options')}</p>
            {draft.extras.map((x, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border)] p-2 sm:grid-cols-12 sm:items-end">
                <div className="col-span-2 sm:col-span-4"><Input label={t('catalog.nameFa')} dir="rtl" value={x.name} onChange={(e) => setExtra(i, { name: e.target.value })} /></div>
                <div className="sm:col-span-2"><Input label={t('catalog.price')} type="number" min={0} value={x.price} onChange={(e) => setExtra(i, { price: e.target.value })} /></div>
                <div className="sm:col-span-3"><Input label={t('catalog.nameEn')} dir="ltr" value={x.en} onChange={(e) => setExtra(i, { en: e.target.value })} /></div>
                <div className="sm:col-span-2"><Input label={t('catalog.nameAr')} dir="rtl" value={x.ar} onChange={(e) => setExtra(i, { ar: e.target.value })} /></div>
                <div className="flex justify-end sm:col-span-1">
                  <Button variant="ghost" size="sm" aria-label={t('common.delete')} onClick={() => set('extras', draft.extras.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
            <Button variant="outline" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => set('extras', [...draft.extras, { name: '', price: '0', en: '', ar: '' }])}>
              {t('catalog.addOption')}
            </Button>
          </div>
        </>
      )}

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium text-[var(--fg)]">{t('catalog.businessTypes')}</legend>
        <p className="text-xs text-[var(--fg-muted)]">{t('catalog.businessTypesHint')}</p>
        <div className="flex flex-wrap gap-2">
          {typeOptions.map(({ slug: v }) => (
            <label key={v} className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm">
              <input type="checkbox" checked={draft.business_types.includes(v)} onChange={() => set('business_types', toggle(draft.business_types, v))} />
              {typeName(v)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
        <Input label={t('catalog.sortOrder')} type="number" min={0} value={draft.sort_order} onChange={(e) => set('sort_order', e.target.value)} />
        <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-[var(--fg)]">
          <input type="checkbox" checked={draft.is_active} onChange={(e) => set('is_active', e.target.checked)} />
          {t('catalog.activeHint')}
        </label>
      </div>
    </div>
  )
}

function EntryDetails({ kind, entry, lists }: { kind: CatalogKind; entry: AnyEntry; lists: Lists }) {
  const t = useTranslations('superadmin')
  if (kind === 'items') {
    const it = entry as CatalogItem
    const names = (ids: string[], from: { id: string; name: string }[]) => from.filter((x) => ids.includes(x.id)).map((x) => x.name).join('، ')
    return (
      <p className="text-xs text-[var(--fg-muted)]">
        {it.category_name} · {t('catalog.suggestedPrice')}: {Number(it.suggested_price).toLocaleString()}
        {it.tags.length > 0 && <> · {names(it.tags, lists.tags)}</>}
        {it.extra_groups.length > 0 && <> · {names(it.extra_groups, lists['extra-groups'])}</>}
      </p>
    )
  }
  if (kind === 'tags') {
    const tag = entry as CatalogTag
    return (
      <p className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
        {tag.icon && <span aria-hidden="true">{tag.icon}</span>}
        {tag.color && <span className="inline-block h-3 w-3 rounded-full border border-[var(--border)]" style={{ background: tag.color }} aria-hidden="true" />}
      </p>
    )
  }
  if (kind === 'extra-groups') {
    const g = entry as CatalogExtraGroup
    return <p className="text-xs text-[var(--fg-muted)] line-clamp-2">{g.extras.map((x) => x.name).join(' · ')}</p>
  }
  const c = entry as CatalogCategory
  return <p className="text-xs text-[var(--fg-muted)]">{t('catalog.itemCount', { count: c.item_count ?? 0 })}</p>
}

export default function PlatformCatalogPage() {
  const t = useTranslations('superadmin')
  const typeName = useBusinessTypeName()
  const typeOptions = useBusinessTypeOptions('all')
  const [kind, setKind] = useState<CatalogKind>('items')
  const [lists, setLists] = useState<Lists | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<AnyEntry | null>(null)

  const [csvOpen, setCsvOpen] = useState(false)
  const load = useCallback(() => {
    setError(null)
    Promise.all(CATALOG_KINDS.map((k) => catalogAdminService.list(k)))
      .then(([categories, items, tags, groups]) =>
        setLists({
          categories: categories as CatalogCategory[],
          items: items as CatalogItem[],
          tags: tags as CatalogTag[],
          'extra-groups': groups as CatalogExtraGroup[],
        }),
      )
      .catch(() => setError(t('common.error')))
  }, [t])
  useEffect(load, [load])

  const shown = useMemo(() => {
    const rows = (lists ?? EMPTY_LISTS)[kind] as AnyEntry[]
    const needle = search.trim().toLowerCase()
    return rows.filter(
      (e) =>
        (!typeFilter || e.business_types.length === 0 || e.business_types.includes(typeFilter as BusinessTypeValue)) &&
        (!needle ||
          e.name.toLowerCase().includes(needle) ||
          CATALOG_TRANSLATION_LANGUAGES.some((l) => (e.translations?.[l]?.name ?? '').toLowerCase().includes(needle))),
    )
  }, [lists, kind, typeFilter, search])

  const save = async () => {
    if (!editing) return
    if (!editing.draft.name.trim()) {
      setFormError(`${t('catalog.nameFa')}: ${t('common.required')}`)
      return
    }
    if (kind === 'items' && !editing.draft.category) {
      setFormError(`${t('catalog.category')}: ${t('common.required')}`)
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const body = toBody(kind, editing.draft)
      const image = editing.draft.image
      if (HAS_IMAGE(kind) && image.file) {
        body.image_asset_id = (await uploadService.uploadFile({ file: image.file, purpose: 'catalog_image' })).assetId
      } else if (HAS_IMAGE(kind) && image.cleared) {
        body.image_asset_id = null
      }
      if (editing.id) await catalogAdminService.update(kind, editing.id, body as never)
      else await catalogAdminService.create(kind, body as never)
      setEditing(null)
      load()
    } catch (err) {
      setFormError(apiErrorMessage(err, t('common.error')))
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setSaving(true)
    try {
      await catalogAdminService.remove(kind, deleting.id)
      setDeleting(null)
      load()
    } catch (err) {
      setError(apiErrorMessage(err, t('common.error')))
      setDeleting(null)
    } finally {
      setSaving(false)
    }
  }

  const openNew = () => {
    const draft = emptyDraft()
    if (typeFilter) draft.business_types = [typeFilter as BusinessTypeValue]
    setFormError(null)
    setEditing({ id: null, draft })
  }

  return (
    <div>
      <PageHeader
        title={t('catalog.title')}
        subtitle={t('catalog.subtitle')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" leftIcon={<FileUp className="h-4 w-4" />} onClick={() => setCsvOpen(true)}>
              {t('csv.importButton')}
            </Button>
            {kind !== 'extra-groups' && (
              <Button variant="ghost" leftIcon={<Download className="h-4 w-4" />} onClick={() => void catalogCsvService.download(kind as CsvKind)}>
                {t('csv.exportButton')}
              </Button>
            )}
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openNew} disabled={kind === 'items' && (lists?.categories.length ?? 0) === 0}>
              {t(`catalog.new.${kind}`)}
            </Button>
          </div>
        }
      />

      <div role="tablist" aria-label={t('catalog.title')} className="mb-4 flex gap-1 overflow-x-auto border-b border-[var(--border)]">
        {CATALOG_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={`min-h-[44px] whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors ${
              kind === k ? 'border-[var(--accent)] text-[var(--accent-text)]' : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            {t(`catalog.kinds.${k}`)}
            {lists && <span className="ms-1.5 text-xs opacity-70">({lists[k].length})</span>}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input aria-label={t('common.search')} placeholder={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label={t('catalog.businessTypes')} className={selectClass} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">{t('catalog.businessTypes')}: {t('common.all')}</option>
          {typeOptions.map(({ slug: v }) => (
            <option key={v} value={v}>{typeName(v)}</option>
          ))}
        </select>
      </div>

      {kind === 'items' && lists && lists.categories.length === 0 && (
        <p className="mb-4 rounded-xl bg-[var(--warning-subtle)] p-3 text-sm text-[var(--warning-text)]">{t('catalog.needCategory')}</p>
      )}
      {error && (
        <div className="mb-4">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}
      {!lists && !error && <p className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>}
      {lists && shown.length === 0 && <p className="py-10 text-center text-sm text-[var(--fg-muted)]">{t('catalog.empty')}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {lists &&
          shown.map((entry) => (
            <Card key={entry.id} padding="sm" className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                {entry.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={resolveMediaUrl(entry.image_url)} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" loading="lazy" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-[var(--fg)]">{entry.name}</p>
                  {(entry.translations?.en?.name || entry.translations?.ar?.name) && (
                    <p className="truncate text-xs text-[var(--fg-muted)]">
                      {[entry.translations?.en?.name, entry.translations?.ar?.name].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <Badge variant={entry.is_active ? 'success' : 'secondary'}>{entry.is_active ? t('templates.active') : t('templates.inactive')}</Badge>
              </div>
              <EntryDetails kind={kind} entry={entry} lists={lists} />
              <p className="text-xs text-[var(--fg-muted)]">
                {entry.business_types.length ? entry.business_types.map((v) => typeName(v)).join('، ') : t('catalog.allTypes')}
              </p>
              <div className="mt-auto flex justify-end gap-2 pt-2">
                <Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleting(entry)}>
                  {t('common.delete')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Pencil className="h-4 w-4" />}
                  onClick={() => {
                    setFormError(null)
                    setEditing({ id: entry.id, draft: draftFrom(kind, entry) })
                  }}
                >
                  {t('common.edit')}
                </Button>
              </div>
            </Card>
          ))}
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t(`catalog.edit.${kind}`) : t(`catalog.new.${kind}`)} size="xl">
        {editing && lists && (
          <div className="space-y-4">
            <EntryForm kind={kind} draft={editing.draft} lists={lists} onChange={(draft) => setEditing({ ...editing, draft })} />
            {formError && <ErrorBox message={formError} />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
              <Button loading={saving} onClick={save}>{t('common.save')}</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title={t('common.delete')} size="sm">
        <p className="mb-4 text-sm text-[var(--fg-muted)]">{t('catalog.deleteConfirm', { name: deleting?.name ?? '' })}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>{t('common.cancel')}</Button>
          <Button variant="destructive" loading={saving} onClick={confirmDelete}>{t('common.delete')}</Button>
        </div>
      </Modal>
      {csvOpen && (
        <CatalogCsvDialog
          open
          onClose={() => setCsvOpen(false)}
          initialKind={kind === 'extra-groups' ? 'items' : (kind as CsvKind)}
          onImported={load}
        />
      )}
    </div>
  )
}
