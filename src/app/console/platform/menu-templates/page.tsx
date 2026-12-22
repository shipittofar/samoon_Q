'use client'

/**
 * Ready-made menus (superusers). A menu is a set of menu-library items: pick
 * them by section; the items' library categories become the menu's sections.
 * New dishes are added in the menu library first (/console/platform/catalog).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useBusinessTypeName, useBusinessTypeOptions } from '@/hooks/useBusinessTypes'
import { Library, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Badge, Card } from '@/components/ui'
import { BusinessTypeLabel, ErrorBox, PageHeader, selectClass } from '@/components/superadmin/shared'
import {
  apiErrorMessage,
  superadminService,
  type BusinessTypeValue,
  type MenuTemplate,
  type MenuTemplateInput,
} from '@/services/superadmin.service'
import { catalogAdminService, type CatalogCategory, type CatalogItem } from '@/services/catalog.service'

const emptyDraft = (businessType: BusinessTypeValue = 'restaurant'): MenuTemplateInput => ({
  name: '',
  description: '',
  business_type: businessType,
  is_active: true,
  item_ids: [],
})

interface LibraryData {
  categories: CatalogCategory[]
  items: CatalogItem[]
}

function ItemPicker({
  library,
  businessType,
  value,
  onChange,
}: {
  library: LibraryData
  businessType: BusinessTypeValue
  value: string[]
  onChange: (ids: string[]) => void
}) {
  const t = useTranslations('superadmin')
  const [search, setSearch] = useState('')
  const [onlyThisType, setOnlyThisType] = useState(true)
  const selected = new Set(value)

  const sections = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return library.categories
      .map((category) => ({
        category,
        items: library.items.filter(
          (item) =>
            item.category === category.id &&
            (selected.has(item.id) ||
              ((!onlyThisType || item.business_types.length === 0 || item.business_types.includes(businessType)) &&
                (!needle ||
                  item.name.toLowerCase().includes(needle) ||
                  (item.translations?.en?.name ?? '').toLowerCase().includes(needle)))),
        ),
      }))
      .filter((s) => s.items.length > 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library, search, onlyThisType, businessType, value])

  const setMany = (ids: string[], on: boolean) => {
    const next = new Set(value)
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
    onChange([...next])
  }

  return (
    <div className="space-y-3" data-testid="template-item-picker">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex-1">
          <Input aria-label={t('common.search')} placeholder={t('common.search')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-[var(--fg)]">
          <input type="checkbox" checked={onlyThisType} onChange={(e) => setOnlyThisType(e.target.checked)} />
          {t('templates.onlyThisType')}
        </label>
      </div>
      <p className="text-sm text-[var(--fg-muted)]">{t('templates.selectedCount', { count: value.length })}</p>

      {library.items.length === 0 ? (
        <p className="rounded-xl bg-[var(--warning-subtle)] p-3 text-sm text-[var(--warning-text)]">
          {t('templates.libraryEmpty')}{' '}
          <Link href="/console/platform/catalog" className="underline">{t('templates.openLibrary')}</Link>
        </p>
      ) : sections.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--fg-muted)]">{t('common.noResults')}</p>
      ) : (
        <div className="max-h-[50vh] space-y-3 overflow-y-auto">
          {sections.map(({ category, items }) => {
            const ids = items.map((i) => i.id)
            const all = ids.every((id) => selected.has(id))
            const some = !all && ids.some((id) => selected.has(id))
            return (
              <fieldset key={category.id} className="rounded-xl border border-[var(--border)] p-3">
                <legend className="px-1">
                  <label className="inline-flex min-h-[36px] items-center gap-2 font-medium text-[var(--fg)]">
                    <input
                      type="checkbox"
                      checked={all}
                      ref={(el) => {
                        if (el) el.indeterminate = some
                      }}
                      onChange={() => setMany(ids, !all)}
                      aria-label={t('templates.wholeSection', { name: category.name })}
                    />
                    {category.name}
                  </label>
                </legend>
                <div className="grid gap-1 sm:grid-cols-2">
                  {items.map((item) => (
                    <label key={item.id} className="inline-flex min-h-[36px] items-center gap-2 text-sm text-[var(--fg)]">
                      <input type="checkbox" checked={selected.has(item.id)} onChange={() => setMany([item.id], !selected.has(item.id))} />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="text-xs text-[var(--fg-muted)]">{Number(item.suggested_price).toLocaleString()}</span>
                      {!item.is_active && <Badge variant="secondary">{t('templates.inactive')}</Badge>}
                    </label>
                  ))}
                </div>
              </fieldset>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function PlatformMenuTemplatesPage() {
  const t = useTranslations('superadmin')
  const typeName = useBusinessTypeName()
  const typeOptions = useBusinessTypeOptions('all')
  const [filter, setFilter] = useState('')
  const [templates, setTemplates] = useState<MenuTemplate[] | null>(null)
  const [library, setLibrary] = useState<LibraryData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id: string | null; draft: MenuTemplateInput } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<MenuTemplate | null>(null)

  const load = useCallback(() => {
    setError(null)
    superadminService
      .listTemplates(filter || undefined)
      .then(setTemplates)
      .catch(() => setError(t('common.error')))
  }, [filter, t])
  useEffect(load, [load])

  const openEditor = (id: string | null, draft: MenuTemplateInput) => {
    setFormError(null)
    setEditing({ id, draft })
    if (!library) {
      Promise.all([catalogAdminService.list('categories'), catalogAdminService.list('items')])
        .then(([categories, items]) => setLibrary({ categories, items }))
        .catch((err) => setFormError(apiErrorMessage(err, t('common.error'))))
    }
  }

  const save = async () => {
    if (!editing) return
    const draft = { ...editing.draft, name: editing.draft.name.trim() }
    if (!draft.name) {
      setFormError(`${t('templates.name')}: ${t('common.required')}`)
      return
    }
    if (draft.item_ids.length === 0) {
      setFormError(t('templates.noItems'))
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      if (editing.id) await superadminService.updateTemplate(editing.id, draft)
      else await superadminService.createTemplate(draft)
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
      await superadminService.deleteTemplate(deleting.id)
      setDeleting(null)
      load()
    } catch (err) {
      setError(apiErrorMessage(err, t('common.error')))
      setDeleting(null)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <PageHeader
        title={t('templates.title')}
        subtitle={t('templates.subtitle')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/console/platform/catalog"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--fg)] hover:bg-[var(--card-hover)]"
            >
              <Library className="h-4 w-4" aria-hidden="true" />
              {t('templates.openLibrary')}
            </Link>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => openEditor(null, emptyDraft((filter as BusinessTypeValue) || 'restaurant'))}>
              {t('templates.new')}
            </Button>
          </div>
        }
      />

      <div className="mb-4">
        <select aria-label={t('templates.businessType')} className={selectClass} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">
            {t('templates.businessType')}: {t('common.all')}
          </option>
          {typeOptions.map(({ slug: v }) => (
            <option key={v} value={v}>
              {typeName(v)}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}
      {!templates && !error && <p className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>}
      {templates && templates.length === 0 && <p className="py-10 text-center text-sm text-[var(--fg-muted)]">{t('templates.empty')}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {templates?.map((tpl) => (
          <Card key={tpl.id} padding="sm" className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-[var(--fg)]">{tpl.name}</p>
                <p className="text-xs text-[var(--fg-muted)]">
                  <BusinessTypeLabel value={tpl.business_type} />
                </p>
              </div>
              <Badge variant={tpl.is_active ? 'success' : 'secondary'}>{tpl.is_active ? t('templates.active') : t('templates.inactive')}</Badge>
            </div>
            {tpl.description && <p className="line-clamp-2 text-sm text-[var(--fg-muted)]">{tpl.description}</p>}
            <p className="text-xs text-[var(--fg-muted)]">
              {t('templates.categories', { count: tpl.category_count })} · {t('templates.items', { count: tpl.item_count })}
            </p>
            <div className="mt-auto flex justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleting(tpl)}>
                {t('common.delete')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Pencil className="h-4 w-4" />}
                onClick={() =>
                  openEditor(tpl.id, {
                    name: tpl.name,
                    description: tpl.description,
                    business_type: tpl.business_type,
                    is_active: tpl.is_active,
                    item_ids: tpl.item_ids,
                  })
                }
              >
                {t('common.edit')}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t('templates.editTitle') : t('templates.newTitle')} size="xl">
        {editing && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={t('templates.name')}
                value={editing.draft.name}
                onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, name: e.target.value } })}
                required
              />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="tpl-type" className="text-sm font-medium text-[var(--fg)]">
                  {t('templates.businessType')}
                </label>
                <select
                  id="tpl-type"
                  className={selectClass}
                  value={editing.draft.business_type}
                  onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, business_type: e.target.value as BusinessTypeValue } })}
                >
                  {typeOptions.map(({ slug: v }) => (
                    <option key={v} value={v}>
                      {typeName(v)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Textarea
              label={t('templates.description')}
              value={editing.draft.description}
              onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, description: e.target.value } })}
              rows={2}
            />
            <label className="flex items-center gap-2 text-sm text-[var(--fg)]">
              <input
                type="checkbox"
                checked={editing.draft.is_active}
                onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, is_active: e.target.checked } })}
              />
              {t('templates.active')}
            </label>
            {library ? (
              <ItemPicker
                library={library}
                businessType={editing.draft.business_type}
                value={editing.draft.item_ids}
                onChange={(item_ids) => setEditing({ ...editing, draft: { ...editing.draft, item_ids } })}
              />
            ) : (
              !formError && <p className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>
            )}
            {formError && <ErrorBox message={formError} />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>
                {t('common.cancel')}
              </Button>
              <Button loading={saving} onClick={save}>
                {t('common.save')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title={t('common.delete')} size="sm">
        <p className="mb-4 text-sm text-[var(--fg-muted)]">{t('templates.deleteConfirm', { name: deleting?.name ?? '' })}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            {t('common.cancel')}
          </Button>
          <Button variant="destructive" loading={saving} onClick={confirmDelete}>
            {t('common.delete')}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
