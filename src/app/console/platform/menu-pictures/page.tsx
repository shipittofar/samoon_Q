'use client'

/**
 * Default menu pictures — superusers keep a bank of ready-made pictures per
 * business type. Whoever adds a menu item, by hand or with an AI scan, is
 * offered the ones that fit its name or category.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useBusinessTypeName, useBusinessTypeOptions } from '@/hooks/useBusinessTypes'
import { ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Badge, Card } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { ErrorBox, PageHeader, selectClass } from '@/components/superadmin/shared'
import { ImageUploader, EMPTY_IMAGE_FIELD } from '@/components/ImageUploader'
import type { ImageFieldValue } from '@/components/ImageUploader/types'
import { validateImageFileForPurpose } from '@/components/ImageUploader/validation'
import { acceptAttributeForPurpose } from '@/lib/upload-validation'
import { runWithConcurrency } from '@/lib/upload-concurrency'
import { uploadService } from '@/services/upload.service'
import { apiErrorMessage, type BusinessTypeValue } from '@/services/superadmin.service'
import { menuPicturesAdminService, nameFromFile, splitWords, type MenuPicture } from '@/services/menu-pictures.service'
import { resolveMediaUrl } from '@/utils/media-url'

export default function MenuPicturesPage() {
  const t = useTranslations('superadmin')
  const typeName = useBusinessTypeName()
  const typeOptions = useBusinessTypeOptions('all')
  const [pictures, setPictures] = useState<MenuPicture[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState('')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<MenuPicture | null>(null)
  const [deleting, setDeleting] = useState<MenuPicture | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setError(null)
    menuPicturesAdminService.list().then(setPictures).catch(() => setError(t('common.error')))
  }, [t])
  useEffect(load, [load])

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (pictures ?? []).filter(
      (p) =>
        (!typeFilter || p.business_types.length === 0 || p.business_types.includes(typeFilter as BusinessTypeValue)) &&
        (!needle ||
          [p.name, p.translations?.en?.name, p.translations?.ar?.name, ...p.keywords, ...p.category_words].some((w) =>
            (w ?? '').toLowerCase().includes(needle),
          )),
    )
  }, [pictures, typeFilter, search])

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await menuPicturesAdminService.remove(deleting.id)
      load()
    } catch (err) {
      setError(apiErrorMessage(err, t('common.error')))
    } finally {
      setDeleting(null)
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title={t('menuPictures.title')}
        subtitle={t('menuPictures.subtitle')}
        actions={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)}>{t('menuPictures.add')}</Button>}
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input aria-label={t('common.search')} placeholder={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label={t('catalog.businessTypes')} className={selectClass} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">{t('catalog.businessTypes')}: {t('common.all')}</option>
          {typeOptions.map(({ slug: v }) => (
            <option key={v} value={v}>{typeName(v)}</option>
          ))}
        </select>
      </div>

      {error && <div className="mb-4"><ErrorBox message={error} onRetry={load} /></div>}
      {!pictures && !error && <p className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>}
      {pictures && shown.length === 0 && (
        <p className="py-10 text-center text-sm text-[var(--fg-muted)]">{pictures.length ? t('common.noResults') : t('menuPictures.empty')}</p>
      )}
      {shown.length > 0 && <p className="mb-2 text-xs text-[var(--fg-muted)]">{t('menuPictures.count', { count: shown.length })}</p>}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {shown.map((p) => (
          <li key={p.id}>
            <Card padding="sm" className="flex h-full flex-col gap-2">
              <div className="relative aspect-square overflow-hidden rounded-lg bg-[var(--bg-secondary)]">
                {p.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={resolveMediaUrl(p.image_url)} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
                )}
                {!p.is_active && <Badge variant="secondary" className="absolute start-1 top-1">{t('templates.inactive')}</Badge>}
              </div>
              <p className="truncate text-sm font-semibold text-[var(--fg)]" dir="auto">{p.name}</p>
              {p.category_words.length > 0 && (
                <p className="line-clamp-2 text-xs text-[var(--fg-muted)]">{t('menuPictures.category')}: {p.category_words.join('، ')}</p>
              )}
              <p className="line-clamp-2 text-xs text-[var(--fg-muted)]">
                {p.business_types.length ? p.business_types.map((v) => typeName(v)).join('، ') : t('catalog.allTypes')}
              </p>
              <div className="mt-auto flex justify-end gap-1">
                <Button variant="ghost" size="sm" aria-label={`${t('common.delete')}: ${p.name}`} onClick={() => setDeleting(p)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
                <Button variant="secondary" size="sm" aria-label={`${t('common.edit')}: ${p.name}`} onClick={() => setEditing(p)}>
                  <Pencil className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>

      {adding && (
        <AddPictures initialType={typeFilter as BusinessTypeValue | ''} onSaved={load} onClose={() => setAdding(false)} />
      )}
      {editing && (
        <EditPicture
          key={editing.id}
          picture={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            load()
          }}
        />
      )}
      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title={t('common.delete')} size="sm">
        <p className="mb-4 text-sm text-[var(--fg-muted)]">{t('menuPictures.deleteConfirm', { name: deleting?.name ?? '' })}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>{t('common.cancel')}</Button>
          <Button variant="destructive" loading={busy} onClick={confirmDelete}>{t('common.delete')}</Button>
        </div>
      </Modal>
    </div>
  )
}

function BusinessTypes({ value, onChange }: { value: BusinessTypeValue[]; onChange: (v: BusinessTypeValue[]) => void }) {
  const t = useTranslations('superadmin')
  const typeName = useBusinessTypeName()
  const typeOptions = useBusinessTypeOptions('all')
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-[var(--fg)]">{t('catalog.businessTypes')}</legend>
      <p className="text-xs text-[var(--fg-muted)]">{t('catalog.businessTypesHint')}</p>
      <div className="flex flex-wrap gap-2">
        {typeOptions.map(({ slug: v }) => (
          <label key={v} className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm">
            <input
              type="checkbox"
              checked={value.includes(v)}
              onChange={() => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])}
            />
            {typeName(v)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

interface NewPicture {
  key: string
  file: File
  preview: string
  name: string
  /** Set once uploaded, so a retry does not upload the file again. */
  assetId?: string
}

let nextKey = 0

/** Several pictures at once: shared business types and categories, a name for each. */
function AddPictures({ initialType, onSaved, onClose }: {
  initialType: BusinessTypeValue | ''
  onSaved: () => void
  onClose: () => void
}) {
  const t = useTranslations('superadmin')
  const [rows, setRows] = useState<NewPicture[]>([])
  const [types, setTypes] = useState<BusinessTypeValue[]>(initialType ? [initialType] : [])
  const [categories, setCategories] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [dragging, setDragging] = useState(false)

  const take = (files: File[]) => {
    const good: NewPicture[] = []
    let refused = ''
    for (const file of files) {
      if (validateImageFileForPurpose(file, 'catalog_image').valid) {
        good.push({ key: `p${nextKey++}`, file, preview: URL.createObjectURL(file), name: nameFromFile(file.name) })
      } else refused = file.name
    }
    setError(refused ? t('menuPictures.unsupported', { name: refused }) : null)
    setRows((before) => [...before, ...good])
  }
  const drop = (row: NewPicture) => {
    URL.revokeObjectURL(row.preview)
    setRows((before) => before.filter((r) => r.key !== row.key))
  }
  const close = () => {
    if (progress) return
    rows.forEach((r) => URL.revokeObjectURL(r.preview))
    onClose()
  }

  const save = async () => {
    if (rows.some((r) => !r.name.trim())) {
      setError(t('menuPictures.nameMissing'))
      return
    }
    setError(null)
    setProgress({ done: 0, total: rows.length })
    const results = await runWithConcurrency(
      rows.map((row) => ({
        id: row.key,
        run: async () => {
          const assetId = row.assetId ?? (await uploadService.uploadFile({ file: row.file, purpose: 'catalog_image' })).assetId
          setRows((before) => before.map((r) => (r.key === row.key ? { ...r, assetId } : r)))
          await menuPicturesAdminService.create({
            name: row.name.trim(),
            image_asset_id: assetId,
            business_types: types,
            category_words: splitWords(categories),
          })
          setProgress((p) => p && { ...p, done: p.done + 1 })
        },
      })),
    )
    setProgress(null)
    onSaved()
    const failed = new Set(results.filter((r) => r.status !== 'fulfilled').map((r) => r.id))
    rows.filter((r) => !failed.has(r.key)).forEach((r) => URL.revokeObjectURL(r.preview))
    if (failed.size === 0) {
      onClose()
      return
    }
    setRows((before) => before.filter((r) => failed.has(r.key)))
    setError(t('menuPictures.someFailed', { count: failed.size }))
  }

  return (
    <Modal open onClose={close} title={t('menuPictures.add')} size="xl">
      <div className="space-y-4">
        <label
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            if (!progress) take(Array.from(e.dataTransfer.files))
          }}
          className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed p-5 text-center focus-within:ring-2 focus-within:ring-[var(--focus-ring)] ${dragging ? 'border-[var(--accent)] bg-[var(--accent-subtle)]' : 'border-[var(--border-strong)]'}`}
        >
          <ImagePlus className="h-6 w-6 text-[var(--accent-text)]" aria-hidden="true" />
          <span className="text-sm font-medium text-[var(--fg)]">{t('menuPictures.choose')}</span>
          <span className="text-xs text-[var(--fg-muted)]">{t('menuPictures.chooseHint')}</span>
          <input
            type="file"
            multiple
            className="sr-only"
            aria-label={t('menuPictures.choose')}
            accept={acceptAttributeForPurpose('catalog_image')}
            disabled={progress !== null}
            onChange={(e) => {
              take(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </label>

        {rows.length > 0 && (
          <>
            <ul className="grid max-h-80 gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
              {rows.map((row) => (
                <li key={row.key} className="flex items-center gap-2 rounded-lg border border-[var(--border)] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={row.preview} alt="" className="h-14 w-14 shrink-0 rounded-md object-cover" />
                  <div className="min-w-0 flex-1">
                    <Input
                      aria-label={`${t('menuPictures.name')} ${row.file.name}`}
                      placeholder={t('menuPictures.namePlaceholder')}
                      dir="auto"
                      maxLength={255}
                      value={row.name}
                      onChange={(e) => {
                        const name = e.target.value
                        setRows((before) => before.map((r) => (r.key === row.key ? { ...r, name } : r)))
                      }}
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={progress !== null}
                    aria-label={t('menuPictures.remove', { name: row.name || row.file.name })}
                    onClick={() => drop(row)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
            <div className="space-y-4 rounded-xl border border-[var(--border)] p-3">
              <p className="text-sm font-semibold text-[var(--fg)]">{t('menuPictures.forAll')}</p>
              <BusinessTypes value={types} onChange={setTypes} />
              <Input
                label={t('menuPictures.categoryWords')}
                hint={t('menuPictures.categoryWordsHint')}
                dir="auto"
                value={categories}
                onChange={(e) => setCategories(e.target.value)}
              />
            </div>
          </>
        )}

        {error && <ErrorBox message={error} />}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {progress && <p role="status" className="me-auto text-sm text-[var(--fg-muted)]">{t('menuPictures.saving', progress)}</p>}
          <Button variant="secondary" disabled={progress !== null} onClick={close}>{t('common.cancel')}</Button>
          <Button loading={progress !== null} disabled={rows.length === 0} onClick={save}>
            {rows.length ? t('menuPictures.saveMany', { count: rows.length }) : t('common.save')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function EditPicture({ picture, onSaved, onClose }: { picture: MenuPicture; onSaved: () => void; onClose: () => void }) {
  const t = useTranslations('superadmin')
  const [image, setImage] = useState<ImageFieldValue>({ ...EMPTY_IMAGE_FIELD, existingUrl: resolveMediaUrl(picture.image_url) })
  const [name, setName] = useState(picture.name)
  const [en, setEn] = useState(picture.translations?.en?.name ?? '')
  const [ar, setAr] = useState(picture.translations?.ar?.name ?? '')
  const [keywords, setKeywords] = useState(picture.keywords.join('، '))
  const [categories, setCategories] = useState(picture.category_words.join('، '))
  const [types, setTypes] = useState(picture.business_types)
  const [active, setActive] = useState(picture.is_active)
  const [order, setOrder] = useState(String(picture.sort_order))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (!name.trim()) return setError(`${t('menuPictures.name')}: ${t('common.required')}`)
    if (image.cleared && !image.file) return setError(t('menuPictures.imageMissing'))
    setSaving(true)
    setError(null)
    try {
      await menuPicturesAdminService.update(picture.id, {
        name: name.trim(),
        translations: {
          ...(en.trim() ? { en: { name: en.trim() } } : {}),
          ...(ar.trim() ? { ar: { name: ar.trim() } } : {}),
        },
        keywords: splitWords(keywords),
        category_words: splitWords(categories),
        business_types: types,
        is_active: active,
        sort_order: Math.max(0, Number(order) || 0),
        ...(image.file
          ? { image_asset_id: (await uploadService.uploadFile({ file: image.file, purpose: 'catalog_image' })).assetId }
          : {}),
      })
      onSaved()
    } catch (err) {
      setError(apiErrorMessage(err, t('common.error')))
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={t('menuPictures.edit')} size="xl">
      <div className="space-y-4">
        <ImageUploader label={t('menuPictures.image')} value={image} onChange={setImage} purpose="catalog_image" />
        <Input label={t('menuPictures.name')} dir="auto" value={name} onChange={(e) => setName(e.target.value)} required />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('catalog.nameEn')} dir="ltr" value={en} onChange={(e) => setEn(e.target.value)} />
          <Input label={t('catalog.nameAr')} dir="rtl" value={ar} onChange={(e) => setAr(e.target.value)} />
        </div>
        <Input label={t('menuPictures.keywords')} hint={t('menuPictures.keywordsHint')} dir="auto" value={keywords} onChange={(e) => setKeywords(e.target.value)} />
        <Input label={t('menuPictures.categoryWords')} hint={t('menuPictures.categoryWordsHint')} dir="auto" value={categories} onChange={(e) => setCategories(e.target.value)} />
        <BusinessTypes value={types} onChange={setTypes} />
        <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
          <Input label={t('catalog.sortOrder')} type="number" min={0} value={order} onChange={(e) => setOrder(e.target.value)} />
          <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-[var(--fg)]">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            {t('menuPictures.activeHint')}
          </label>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button loading={saving} onClick={save}>{t('common.save')}</Button>
        </div>
      </div>
    </Modal>
  )
}
