'use client'

/**
 * Business types and their categories: superusers name each type, title its
 * category section ("Cuisine", "Fitness Type"), and keep the categories owners
 * choose from. A category in use is never silently lost: deleting it asks for
 * another one to put in its place.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ChevronDown, Languages, Pencil, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { Badge, Card } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { ErrorBox, PageHeader, selectClass } from '@/components/superadmin/shared'
import { BUSINESS_TYPES_KEY } from '@/hooks/useBusinessTypes'
import { apiErrorMessage } from '@/services/superadmin.service'
import {
  CATALOG_LANGUAGES,
  businessTypesAdminService as service,
  type BusinessTypeRow,
  type CatalogLanguage,
  type CatalogNames,
  type CategoryRow,
} from '@/services/business-types.service'
import { cn } from '@/utils'

type NameDraft = Record<CatalogLanguage, string>

/** What the form edits: a type, or a category of `typeId`; `id` null = a new one. */
interface Draft {
  id: number | null
  typeId: number | null
  names: NameDraft
  labels: NameDraft
  icon: string
}

const nameDraft = (names: CatalogNames = {}): NameDraft => ({ fa: names.fa ?? '', en: names.en ?? '', ar: names.ar ?? '' })
/** An emptied name is sent empty, so it is really removed. */
const trimmed = (draft: NameDraft): CatalogNames =>
  Object.fromEntries(CATALOG_LANGUAGES.map((code) => [code, draft[code].trim()]))
const anyName = (draft: NameDraft) => CATALOG_LANGUAGES.some((code) => draft[code].trim())
const nameOf = (names: CatalogNames, fallback: string) => names.fa || names.en || names.ar || fallback
const usedBy = (category: CategoryRow) => category.usage.businesses + category.usage.branches + category.usage.requests

function moved<T>(list: readonly T[], index: number, step: -1 | 1): T[] {
  const order = [...list]
  ;[order[index], order[index + step]] = [order[index + step]!, order[index]!]
  return order
}

export default function BusinessTypesPage() {
  const t = useTranslations('superadmin')
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<BusinessTypeRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [editing, setEditing] = useState<Draft | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<{ type: BusinessTypeRow; category?: CategoryRow } | null>(null)
  const [replacement, setReplacement] = useState('')
  const [busy, setBusy] = useState(false)
  const [translating, setTranslating] = useState<number | 'all' | null>(null)

  const load = useCallback(() => {
    setError(null)
    service.list().then(setRows).catch(() => setError(t('common.error')))
  }, [t])
  useEffect(load, [load])

  /** Every change answers with the whole list. False when it was refused. */
  const run = async (change: Promise<BusinessTypeRow[]>, onError?: (message: string) => void): Promise<boolean> => {
    setBusy(true)
    try {
      setRows(await change)
      // Forms, public pages and Discover read the list through React Query.
      void queryClient.invalidateQueries({ queryKey: BUSINESS_TYPES_KEY })
      return true
    } catch (err) {
      const message = apiErrorMessage(err, t('common.error'))
      if (onError) onError(message)
      else toast.error(message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const edit = (draft: Partial<Draft>) => {
    setFormError(null)
    setEditing({ id: null, typeId: null, names: nameDraft(), labels: nameDraft(), icon: '', ...draft })
  }

  const save = async () => {
    if (!editing) return
    const { id, typeId } = editing
    if (!anyName(editing.names)) return setFormError(t('businessTypesPage.needName'))
    if (typeId === null && !anyName(editing.labels)) return setFormError(t('businessTypesPage.needLabel'))
    const names = trimmed(editing.names)
    const type = { names, category_labels: trimmed(editing.labels), icon: editing.icon.trim() }
    const ok = await run(
      typeId === null
        ? id === null ? service.create(type) : service.update(id, type)
        : id === null ? service.addCategory(typeId, { names }) : service.updateCategory(id, { names }),
      setFormError,
    )
    if (!ok) return
    setEditing(null)
    toast.success(t('businessTypesPage.saved'))
  }

  const translate = async (id?: number) => {
    setTranslating(id ?? 'all')
    try {
      const result = await service.translate(id === undefined ? undefined : [id])
      setRows(result.results)
      void queryClient.invalidateQueries({ queryKey: BUSINESS_TYPES_KEY })
      if (result.translated) toast.success(t('amenities.translated', { count: result.translated }))
      else toast(t('amenities.nothingTranslated'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('amenities.translateFailed')))
    } finally {
      setTranslating(null)
    }
  }

  const askDelete = (type: BusinessTypeRow, category?: CategoryRow) => {
    setReplacement('')
    setFormError(null)
    setDeleting({ type, category })
  }

  const remove = async () => {
    if (!deleting) return
    const { type, category } = deleting
    const ok = await run(
      category ? service.removeCategory(category.id, replacement ? Number(replacement) : undefined) : service.remove(type.id),
      setFormError,
    )
    if (ok) setDeleting(null)
  }

  const isMissing = (row: BusinessTypeRow) => row.missing.length > 0 || row.categories.some((c) => c.missing.length > 0)
  const deletingInUse = deleting?.category ? usedBy(deleting.category) : 0
  const names = (list: CatalogNames) => (
    <dl className="grid gap-1 text-sm sm:grid-cols-3">
      {CATALOG_LANGUAGES.map((code) => (
        <div key={code} className="flex min-w-0 gap-1.5">
          <dt className="shrink-0 text-[var(--fg-muted)]">{t(`amenities.lang.${code}`)}:</dt>
          <dd dir={code === 'en' ? 'ltr' : 'rtl'} className={cn('truncate', list[code] ? 'text-[var(--fg)]' : 'italic text-[var(--warning-text)]')}>
            {list[code] || t('amenities.missing')}
          </dd>
        </div>
      ))}
    </dl>
  )
  const nameInputs = (field: 'names' | 'labels', draft: Draft) => (
    <div className="grid gap-3 sm:grid-cols-3">
      {CATALOG_LANGUAGES.map((code) => (
        <Input
          key={code}
          id={`business-type-${field}-${code}`}
          label={t(`amenities.lang.${code}`)}
          dir={code === 'en' ? 'ltr' : 'rtl'}
          value={draft[field][code]}
          maxLength={80}
          onChange={(e) => setEditing({ ...draft, [field]: { ...draft[field], [code]: e.target.value } })}
        />
      ))}
    </div>
  )

  return (
    <div>
      <PageHeader
        title={t('businessTypesPage.title')}
        subtitle={t('businessTypesPage.subtitle')}
        actions={
          <>
            <Button
              variant="secondary"
              leftIcon={<Languages className="h-4 w-4" aria-hidden="true" />}
              loading={translating === 'all'}
              disabled={translating !== null || !rows?.some(isMissing)}
              onClick={() => void translate()}
            >
              {t('amenities.translateAll')}
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => edit({})}>
              {t('businessTypesPage.addType')}
            </Button>
          </>
        }
      />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!rows && !error && <p role="status" className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>}
      {rows?.length === 0 && <p className="text-sm text-[var(--fg-muted)]">{t('businessTypesPage.empty')}</p>}

      <ul className="space-y-3">
        {rows?.map((row, index) => {
          const open = openId === row.id
          return (
            <li key={row.id}>
              <Card className="p-4" data-testid={`business-type-${row.slug}`}>
                <div className="flex flex-wrap items-start gap-3">
                  <Arrows
                    first={index === 0}
                    last={index === rows.length - 1}
                    disabled={busy}
                    onMove={(step) => void run(service.reorder(moved(rows, index, step).map((r) => r.id)))}
                  />
                  <div className={cn('min-w-0 flex-1 space-y-2', !row.is_active && 'opacity-70')}>
                    <div className="flex flex-wrap items-center gap-2">
                      {row.icon && <span className="text-lg" aria-hidden="true">{row.icon}</span>}
                      <h2 className="font-semibold text-[var(--fg)]">{nameOf(row.names, row.slug)}</h2>
                      {!row.is_active && <Badge variant="secondary">{t('amenities.off')}</Badge>}
                      <Badge variant="outline">{t('businessTypesPage.businesses', { count: row.businesses })}</Badge>
                    </div>
                    {names(row.names)}
                    <p className="pt-1 text-xs font-medium text-[var(--fg-muted)]">{t('businessTypesPage.sectionTitle')}</p>
                    {names(row.category_labels)}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <ActiveToggle
                      checked={row.is_active}
                      disabled={busy}
                      name={nameOf(row.names, row.slug)}
                      onChange={(is_active) => void run(service.update(row.id, { is_active }))}
                    />
                    {isMissing(row) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Languages className="h-4 w-4" aria-hidden="true" />}
                        loading={translating === row.id}
                        disabled={translating !== null}
                        onClick={() => void translate(row.id)}
                      >
                        {t('amenities.translate')}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => edit({ id: row.id, names: nameDraft(row.names), labels: nameDraft(row.category_labels), icon: row.icon })}
                    >
                      {t('amenities.edit')}
                    </Button>
                    {!row.built_in && (
                      <IconButton label={t('common.delete')} danger onClick={() => askDelete(row)}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </IconButton>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`categories-${row.id}`}
                  onClick={() => setOpenId(open ? null : row.id)}
                  className="mt-3 flex min-h-11 w-full items-center justify-between gap-2 border-t border-[var(--border)] pt-2 text-sm font-medium text-[var(--accent-text)]"
                >
                  {t('businessTypesPage.categories', { count: row.categories.length })}
                  <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
                </button>
                {open && (
                  <div id={`categories-${row.id}`} className="space-y-2 pt-1">
                    {row.categories.length === 0 && <p className="py-3 text-sm text-[var(--fg-muted)]">{t('businessTypesPage.noCategories')}</p>}
                    <ul className="divide-y divide-[var(--border)]">
                      {row.categories.map((category, at) => (
                        <li key={category.id} className="flex flex-wrap items-center gap-3 py-2" data-testid={`category-${category.slug}`}>
                          <Arrows
                            inline
                            first={at === 0}
                            last={at === row.categories.length - 1}
                            disabled={busy}
                            onMove={(step) => void run(service.reorderCategories(row.id, moved(row.categories, at, step).map((c) => c.id)))}
                          />
                          <div className={cn('min-w-48 flex-1 space-y-1', !category.is_active && 'opacity-70')}>
                            {names(category.names)}
                            <p className="text-xs text-[var(--fg-muted)]">
                              {usedBy(category) ? t('businessTypesPage.usage', category.usage) : t('businessTypesPage.unused')}
                              {!category.is_active && ` · ${t('amenities.off')}`}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            <ActiveToggle
                              checked={category.is_active}
                              disabled={busy}
                              name={nameOf(category.names, category.slug)}
                              onChange={(is_active) => void run(service.updateCategory(category.id, { is_active }))}
                            />
                            <IconButton label={t('amenities.edit')} onClick={() => edit({ id: category.id, typeId: row.id, names: nameDraft(category.names) })}>
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </IconButton>
                            <IconButton label={t('common.delete')} danger onClick={() => askDelete(row, category)}>
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </IconButton>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <Button variant="secondary" size="sm" leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => edit({ typeId: row.id })}>
                      {t('businessTypesPage.addCategory')}
                    </Button>
                  </div>
                )}
              </Card>
            </li>
          )
        })}
      </ul>

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t(
          editing?.typeId == null
            ? editing?.id ? 'businessTypesPage.editType' : 'businessTypesPage.addType'
            : editing.id ? 'businessTypesPage.editCategory' : 'businessTypesPage.addCategory',
        )}
        size="lg"
      >
        {editing && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-[var(--fg)]">{t('businessTypesPage.name')}</legend>
              {nameInputs('names', editing)}
            </fieldset>
            {editing.typeId === null && (
              <>
                <fieldset>
                  <legend className="text-sm font-semibold text-[var(--fg)]">{t('businessTypesPage.sectionTitle')}</legend>
                  <p className="mb-2 text-xs text-[var(--fg-muted)]">{t('businessTypesPage.sectionTitleHint')}</p>
                  {nameInputs('labels', editing)}
                </fieldset>
                <Input
                  id="business-type-icon"
                  label={t('businessTypesPage.icon')}
                  value={editing.icon}
                  maxLength={16}
                  onChange={(e) => setEditing({ ...editing, icon: e.target.value })}
                />
              </>
            )}
            <p className="text-xs text-[var(--fg-muted)]">{t('amenities.namesHint')}</p>
            {formError && <ErrorBox message={formError} />}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
              <Button type="submit" loading={busy}>{t('common.save')}</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title={t('common.delete')} size="sm">
        {deleting && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--fg)]">
              {t('businessTypesPage.deleteConfirm', {
                name: deleting.category ? nameOf(deleting.category.names, deleting.category.slug) : nameOf(deleting.type.names, deleting.type.slug),
              })}
            </p>
            {deleting.category && deletingInUse > 0 && (
              <div className="space-y-2">
                <p className="text-sm text-[var(--warning-text)]">
                  {t('businessTypesPage.usage', deleting.category.usage)} — {t('businessTypesPage.replaceHint')}
                </p>
                <label htmlFor="replacement" className="block text-sm font-medium text-[var(--fg)]">{t('businessTypesPage.replaceWith')}</label>
                <select id="replacement" className={cn(selectClass, 'w-full')} value={replacement} onChange={(e) => setReplacement(e.target.value)}>
                  <option value="">{t('businessTypesPage.pickReplacement')}</option>
                  {deleting.type.categories
                    .filter((c) => c.id !== deleting.category?.id && c.is_active)
                    .map((c) => <option key={c.id} value={c.id}>{nameOf(c.names, c.slug)}</option>)}
                </select>
              </div>
            )}
            {formError && <ErrorBox message={formError} />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeleting(null)}>{t('common.cancel')}</Button>
              <Button variant="destructive" loading={busy} disabled={deletingInUse > 0 && !replacement} onClick={() => void remove()}>
                {t('common.delete')}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function Arrows({ first, last, disabled, inline, onMove }: {
  first: boolean
  last: boolean
  disabled: boolean
  inline?: boolean
  onMove: (step: -1 | 1) => void
}) {
  const t = useTranslations('superadmin.amenities')
  return (
    <div className={cn('flex shrink-0 gap-1', !inline && 'flex-col')}>
      <IconButton label={t('moveUp')} disabled={disabled || first} onClick={() => onMove(-1)}>
        <ArrowUp className="h-4 w-4" aria-hidden="true" />
      </IconButton>
      <IconButton label={t('moveDown')} disabled={disabled || last} onClick={() => onMove(1)}>
        <ArrowDown className="h-4 w-4" aria-hidden="true" />
      </IconButton>
    </div>
  )
}

function ActiveToggle({ checked, disabled, name, onChange }: { checked: boolean; disabled: boolean; name: string; onChange: (on: boolean) => void }) {
  const t = useTranslations('superadmin.amenities')
  return (
    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-[13px] text-[var(--fg)]">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(!checked)}
        aria-label={`${t('active')}: ${name}`}
        className="h-4 w-4 accent-[var(--accent)]"
      />
      {t('active')}
    </label>
  )
}

function IconButton({ label, onClick, disabled, danger, children }: {
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] disabled:opacity-40',
        danger
          ? 'text-[var(--danger-text)] hover:bg-[var(--danger-subtle)]'
          : 'text-[var(--fg-muted)] hover:bg-[var(--card-hover)]',
      )}
    >
      {children}
    </button>
  )
}
