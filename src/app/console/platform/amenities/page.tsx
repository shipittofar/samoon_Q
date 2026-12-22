'use client'

/**
 * Branch amenities (Wi-Fi, parking, showers…): superusers keep the list an
 * owner picks from when editing a branch. Each amenity belongs to business
 * types, so owners only see the ones that fit; names are kept in fa / en / ar
 * and AI can fill the empty ones.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useBusinessTypeName, useBusinessTypeOptions } from '@/hooks/useBusinessTypes'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Languages, Pencil, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { Badge, Card } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { ErrorBox, PageHeader } from '@/components/superadmin/shared'
import { AMENITIES_KEY } from '@/hooks/useAmenities'
import { apiErrorMessage, type BusinessTypeValue } from '@/services/superadmin.service'
import {
  AMENITY_LANGUAGES,
  amenitiesAdminService,
  type AmenityLanguage,
  type AmenityNames,
  type AmenityRow,
  keyFromName,
} from '@/services/amenities.service'
import { cn } from '@/utils'

interface Draft {
  key: string
  icon: string
  names: Record<AmenityLanguage, string>
  business_types: BusinessTypeValue[]
  is_active: boolean
}

const emptyDraft = (): Draft => ({ key: '', icon: '', names: { fa: '', en: '', ar: '' }, business_types: [], is_active: true })

const draftFrom = (row: AmenityRow): Draft => ({
  key: row.key,
  icon: row.icon,
  names: { fa: row.names.fa ?? '', en: row.names.en ?? '', ar: row.names.ar ?? '' },
  business_types: [...row.business_types],
  is_active: row.is_active,
})

export default function AmenitiesPage() {
  const t = useTranslations('superadmin')
  const typeName = useBusinessTypeName()
  const typeOptions = useBusinessTypeOptions('all')
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<AmenityRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id: number | null; draft: Draft } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<AmenityRow | null>(null)
  const [translating, setTranslating] = useState<number | 'all' | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const load = useCallback(() => {
    setError(null)
    amenitiesAdminService.list().then(setRows).catch(() => setError(t('common.error')))
  }, [t])
  useEffect(load, [load])

  // Owners' forms and public pages read the list through React Query.
  const changed = () => void queryClient.invalidateQueries({ queryKey: AMENITIES_KEY })

  const nameOf = (row: AmenityRow) => row.names.fa || row.names.en || row.names.ar || row.key
  const missingCount = (rows ?? []).filter((r) => r.missing.length > 0).length

  const save = async () => {
    if (!editing) return
    const { id, draft } = editing
    const names: AmenityNames = {}
    for (const code of AMENITY_LANGUAGES) if (draft.names[code].trim()) names[code] = draft.names[code].trim()
    const key = id ? draft.key : draft.key.trim() || keyFromName(draft.names.en)
    if (!Object.keys(names).length) return setFormError(t('amenities.needName'))
    if (!draft.business_types.length) return setFormError(t('amenities.needType'))
    if (!key) return setFormError(t('amenities.needKey'))
    setSaving(true)
    setFormError(null)
    try {
      const body = { icon: draft.icon.trim(), names, business_types: draft.business_types, is_active: draft.is_active }
      const row = id ? await amenitiesAdminService.update(id, body) : await amenitiesAdminService.create({ ...body, key })
      setRows((current) => {
        const list = current ?? []
        return id ? list.map((r) => (r.id === id ? row : r)) : [...list, row]
      })
      setEditing(null)
      changed()
      toast.success(t('amenities.saved'))
    } catch (err) {
      setFormError(apiErrorMessage(err, t('common.error')))
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (row: AmenityRow) => {
    setBusyId(row.id)
    try {
      const next = await amenitiesAdminService.update(row.id, { is_active: !row.is_active })
      setRows((current) => (current ?? []).map((r) => (r.id === row.id ? next : r)))
      changed()
    } catch (err) {
      toast.error(apiErrorMessage(err, t('common.error')))
    } finally {
      setBusyId(null)
    }
  }

  const move = async (index: number, step: -1 | 1) => {
    if (!rows) return
    const target = index + step
    if (target < 0 || target >= rows.length) return
    const order = [...rows]
    ;[order[index], order[target]] = [order[target]!, order[index]!]
    setRows(order)
    try {
      setRows(await amenitiesAdminService.reorder(order.map((r) => r.id)))
      changed()
    } catch (err) {
      toast.error(apiErrorMessage(err, t('common.error')))
      load()
    }
  }

  const translate = async (id?: number) => {
    setTranslating(id ?? 'all')
    try {
      const result = await amenitiesAdminService.translate(id ? [id] : undefined)
      setRows(result.results)
      changed()
      if (result.translated) toast.success(t('amenities.translated', { count: result.translated }))
      else toast(t('amenities.nothingTranslated'))
    } catch (err) {
      toast.error(apiErrorMessage(err, t('amenities.translateFailed')))
    } finally {
      setTranslating(null)
    }
  }

  const remove = async () => {
    if (!deleting) return
    const row = deleting
    setBusyId(row.id)
    try {
      await amenitiesAdminService.remove(row.id)
      setRows((current) => (current ?? []).filter((r) => r.id !== row.id))
      setDeleting(null)
      changed()
    } catch (err) {
      toast.error(apiErrorMessage(err, t('common.error')))
    } finally {
      setBusyId(null)
    }
  }

  const setDraft = (change: Partial<Draft>) => setEditing((e) => (e ? { ...e, draft: { ...e.draft, ...change } } : e))

  return (
    <div>
      <PageHeader
        title={t('amenities.title')}
        subtitle={t('amenities.subtitle')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              leftIcon={<Languages className="h-4 w-4" aria-hidden="true" />}
              loading={translating === 'all'}
              disabled={translating !== null || missingCount === 0}
              onClick={() => void translate()}
              data-testid="amenities-translate-all"
            >
              {t('amenities.translateAll')}
            </Button>
            <Button
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setFormError(null)
                setEditing({ id: null, draft: emptyDraft() })
              }}
            >
              {t('amenities.add')}
            </Button>
          </div>
        }
      />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!rows && !error && <p className="text-sm text-[var(--fg-muted)]">{t('common.loading')}</p>}
      {rows && rows.length === 0 && <p className="text-sm text-[var(--fg-muted)]">{t('amenities.empty')}</p>}
      {rows && rows.length > 0 && (
        <ul className="space-y-3">
          {rows.map((row, index) => (
            <li key={row.id}>
              <Card className={cn('p-4', !row.is_active && 'opacity-70')} data-testid={`amenity-${row.key}`}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="flex shrink-0 flex-col gap-1">
                    <IconButton label={t('amenities.moveUp')} disabled={index === 0} onClick={() => void move(index, -1)}>
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                    <IconButton label={t('amenities.moveDown')} disabled={index === rows.length - 1} onClick={() => void move(index, 1)}>
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {/\p{Extended_Pictographic}/u.test(row.icon) && <span className="text-lg" aria-hidden="true">{row.icon}</span>}
                      <p className="font-semibold text-[var(--fg)]">{nameOf(row)}</p>
                      <code className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 text-xs text-[var(--fg-muted)]" dir="ltr">{row.key}</code>
                      {!row.is_active && <Badge variant="secondary">{t('amenities.off')}</Badge>}
                    </div>
                    <dl className="grid gap-1 text-sm sm:grid-cols-3">
                      {AMENITY_LANGUAGES.map((code) => (
                        <div key={code} className="flex min-w-0 gap-1.5">
                          <dt className="shrink-0 text-[var(--fg-muted)]">{t(`amenities.lang.${code}`)}:</dt>
                          <dd
                            dir={code === 'en' ? 'ltr' : 'rtl'}
                            className={cn('truncate', row.names[code] ? 'text-[var(--fg)]' : 'italic text-[var(--warning-text)]')}
                          >
                            {row.names[code] || t('amenities.missing')}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <div className="flex flex-wrap gap-1.5">
                      {row.business_types.map((type) => (
                        <Badge key={type} variant="outline">{typeName(type)}</Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-[13px] text-[var(--fg)]">
                      <input
                        type="checkbox"
                        checked={row.is_active}
                        disabled={busyId === row.id}
                        onChange={() => void toggleActive(row)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      {t('amenities.active')}
                    </label>
                    {row.missing.length > 0 && (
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
                      onClick={() => {
                        setFormError(null)
                        setEditing({ id: row.id, draft: draftFrom(row) })
                      }}
                    >
                      {t('amenities.edit')}
                    </Button>
                    <IconButton label={t('common.delete')} danger onClick={() => setDeleting(row)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? t('amenities.edit') : t('amenities.add')}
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
            <div className="grid gap-3 sm:grid-cols-3">
              {AMENITY_LANGUAGES.map((code) => (
                <Input
                  key={code}
                  id={`amenity-name-${code}`}
                  label={t(`amenities.lang.${code}`)}
                  dir={code === 'en' ? 'ltr' : 'rtl'}
                  value={editing.draft.names[code]}
                  maxLength={80}
                  onChange={(e) => setDraft({ names: { ...editing.draft.names, [code]: e.target.value } })}
                />
              ))}
            </div>
            <p className="text-xs text-[var(--fg-muted)]">{t('amenities.namesHint')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                id="amenity-key"
                label={t('amenities.key')}
                hint={editing.id ? t('amenities.keyLocked') : t('amenities.keyHint')}
                dir="ltr"
                value={editing.id ? editing.draft.key : editing.draft.key || keyFromName(editing.draft.names.en)}
                disabled={editing.id !== null}
                maxLength={64}
                onChange={(e) => setDraft({ key: e.target.value })}
              />
              <Input
                id="amenity-icon"
                label={t('amenities.icon')}
                hint={t('amenities.iconHint')}
                value={editing.draft.icon}
                maxLength={64}
                onChange={(e) => setDraft({ icon: e.target.value })}
              />
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-[var(--fg)]">{t('amenities.types')}</legend>
              <div className="flex flex-wrap gap-2">
                {typeOptions.map(({ slug: type }) => {
                  const on = editing.draft.business_types.includes(type)
                  return (
                    <button
                      key={type}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setDraft({
                          business_types: on
                            ? editing.draft.business_types.filter((v) => v !== type)
                            : [...editing.draft.business_types, type],
                        })
                      }
                      className={cn(
                        'inline-flex min-h-10 items-center rounded-xl border px-3.5 py-2 text-sm transition-colors',
                        on
                          ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] font-medium text-[var(--accent-text)]'
                          : 'border-[var(--border)] text-[var(--fg-secondary)] hover:bg-[var(--card-hover)]',
                      )}
                    >
                      {typeName(type)}
                    </button>
                  )
                })}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm text-[var(--fg)]">
              <input
                type="checkbox"
                checked={editing.draft.is_active}
                onChange={(e) => setDraft({ is_active: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              {t('amenities.activeHint')}
            </label>
            {formError && <p className="text-sm text-[var(--danger-text)]" role="alert">{formError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
              <Button type="submit" loading={saving}>{t('common.save')}</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title={t('common.delete')} size="sm">
        <p className="mb-4 text-sm text-[var(--fg-muted)]">
          {t('amenities.deleteConfirm', { name: deleting ? nameOf(deleting) : '' })}
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>{t('common.cancel')}</Button>
          <Button variant="destructive" loading={busyId === deleting?.id} onClick={() => void remove()}>{t('common.delete')}</Button>
        </div>
      </Modal>
    </div>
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
