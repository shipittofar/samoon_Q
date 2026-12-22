'use client'

/**
 * Ready-made settings (superusers): weekly working hours, reservation rules
 * and website designs that owners apply from their own forms ("Use a
 * ready-made …"). Website designs are captured in the website builder with
 * "Save design as preset"; here they are named, offered and switched off.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useBusinessTypeName, useBusinessTypeOptions } from '@/hooks/useBusinessTypes'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Badge, Card } from '@/components/ui'
import { ErrorBox, PageHeader } from '@/components/superadmin/shared'
import { ReservationRulesForm } from '@/components/admin/ReservationRulesForm'
import { apiErrorMessage, type BusinessTypeValue } from '@/services/superadmin.service'
import { reservationRulesService, type RuleLimits, type RuleValues } from '@/services/reservation-rules.service'
import {
  PRESET_KINDS,
  presetAdminService,
  type PlatformPreset,
  type PresetDataByKind,
  type PresetKind,
} from '@/services/presets.service'
import type { BranchBusinessHours } from '@/types/branch'
import { isFeatureLocked } from '@/config/locked-features'

/** Website designs belong to the parked website builder (src/config/locked-features.ts). */
const VISIBLE_KINDS = PRESET_KINDS.filter((k) => k !== 'website_layout' || !isFeatureLocked('websiteBuilder'))

const DAYS: BranchBusinessHours['day'][] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const defaultWeek = (): BranchBusinessHours[] => DAYS.map((day) => ({ day, open: '09:00', close: '22:00', isClosed: false }))

interface Draft {
  name: string
  description: string
  en: string
  ar: string
  business_types: BusinessTypeValue[]
  is_active: boolean
  sort_order: string
  days: BranchBusinessHours[]
  rules: RuleValues
  design: PresetDataByKind['website_layout']
}

const emptyDraft = (): Draft => ({
  name: '', description: '', en: '', ar: '', business_types: [], is_active: true, sort_order: '0',
  days: defaultWeek(), rules: {}, design: {},
})

function draftFrom(preset: PlatformPreset): Draft {
  const d = emptyDraft()
  d.name = preset.name
  d.description = preset.description
  d.en = preset.translations?.en?.name ?? ''
  d.ar = preset.translations?.ar?.name ?? ''
  d.business_types = preset.business_types
  d.is_active = preset.is_active
  d.sort_order = String(preset.sort_order ?? 0)
  if (preset.kind === 'working_hours') d.days = (preset.data as PresetDataByKind['working_hours']).days
  if (preset.kind === 'reservation_rules') d.rules = preset.data as RuleValues
  if (preset.kind === 'website_layout') d.design = preset.data as PresetDataByKind['website_layout']
  return d
}

function bodyFrom(kind: PresetKind, d: Draft) {
  const translations: Record<string, { name: string }> = {}
  if (d.en.trim()) translations.en = { name: d.en.trim() }
  if (d.ar.trim()) translations.ar = { name: d.ar.trim() }
  const data = kind === 'working_hours' ? { days: d.days } : kind === 'reservation_rules' ? d.rules : d.design
  return {
    name: d.name.trim(), description: d.description.trim(), translations, business_types: d.business_types,
    is_active: d.is_active, sort_order: Number(d.sort_order) || 0, data,
  }
}

function WeekEditor({ days, onChange }: { days: BranchBusinessHours[]; onChange: (d: BranchBusinessHours[]) => void }) {
  const t = useTranslations('presets')
  const set = (day: string, patch: Partial<BranchBusinessHours>) => onChange(days.map((h) => (h.day === day ? { ...h, ...patch } : h)))
  return (
    <div className="space-y-2" data-testid="preset-week-editor">
      {days.map((h) => (
        <div key={h.day} className="flex flex-wrap items-center gap-3">
          <span className="w-24 shrink-0 text-sm font-medium">{t(`days.${h.day}`)}</span>
          <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-[var(--fg-muted)]">
            <input type="checkbox" checked={h.isClosed} onChange={(e) => set(h.day, { isClosed: e.target.checked })} />
            {t('closed')}
          </label>
          {!h.isClosed && (
            <>
              <input type="time" aria-label={t('opensAt', { day: t(`days.${h.day}`) })} value={h.open} onChange={(e) => set(h.day, { open: e.target.value })} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-sm" />
              <span className="text-xs text-[var(--fg-muted)]">–</span>
              <input type="time" aria-label={t('closesAt', { day: t(`days.${h.day}`) })} value={h.close} onChange={(e) => set(h.day, { close: e.target.value })} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-sm" />
            </>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const first = days[0]
          onChange(days.map((h) => ({ ...h, open: first.open, close: first.close })))
        }}
      >
        {t('copyMonday')}
      </Button>
    </div>
  )
}

function Summary({ preset }: { preset: PlatformPreset }) {
  const t = useTranslations('presets')
  if (preset.kind === 'working_hours') {
    const days = (preset.data as PresetDataByKind['working_hours']).days
    const open = days.filter((d) => !d.isClosed)
    return (
      <p className="text-xs text-[var(--fg-muted)]" dir="auto">
        {open.length ? `${open[0].open}–${open[0].close}` : t('closedAllWeek')} ·{' '}
        {t('openDays', { count: open.length })}
      </p>
    )
  }
  if (preset.kind === 'reservation_rules') {
    return <p className="text-xs text-[var(--fg-muted)]">{t('ruleCount', { count: Object.keys(preset.data).length })}</p>
  }
  const design = preset.data as PresetDataByKind['website_layout']
  return (
    <p className="text-xs text-[var(--fg-muted)]">
      {[design.brandTheme, design.sections ? t('sectionCount', { count: design.sections.filter((s) => s.enabled).length }) : null]
        .filter(Boolean)
        .join(' · ')}
    </p>
  )
}

export default function PlatformPresetsPage() {
  const t = useTranslations('presets')
  const typeName = useBusinessTypeName()
  const typeOptions = useBusinessTypeOptions('all')
  const ts = useTranslations('superadmin')
  const [kind, setKind] = useState<PresetKind>('working_hours')
  const [presets, setPresets] = useState<PlatformPreset[] | null>(null)
  const [limits, setLimits] = useState<RuleLimits | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<PlatformPreset | null>(null)

  const load = useCallback(() => {
    setPresets(null)
    setError(null)
    presetAdminService
      .list(kind)
      .then((rows) => setPresets(rows as PlatformPreset[]))
      .catch(() => setError(ts('common.error')))
  }, [kind, ts])
  useEffect(load, [load])
  useEffect(() => {
    if (kind === 'reservation_rules' && !limits) {
      reservationRulesService.platform().then((p) => setLimits(p.limits)).catch(() => undefined)
    }
  }, [kind, limits])

  const canCreate = kind !== 'website_layout'
  const draft = editing?.draft
  const setDraft = (patch: Partial<Draft>) => editing && setEditing({ ...editing, draft: { ...editing.draft, ...patch } })

  const save = async () => {
    if (!editing) return
    if (!editing.draft.name.trim()) {
      setFormError(`${t('name')}: ${ts('common.required')}`)
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const body = bodyFrom(kind, editing.draft) as never
      if (editing.id) await presetAdminService.update(kind, editing.id, body)
      else await presetAdminService.create(kind, body)
      setEditing(null)
      load()
    } catch (err) {
      setFormError(apiErrorMessage(err, ts('common.error')))
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setSaving(true)
    try {
      await presetAdminService.remove(kind, deleting.id)
      setDeleting(null)
      load()
    } catch (err) {
      setError(apiErrorMessage(err, ts('common.error')))
      setDeleting(null)
    } finally {
      setSaving(false)
    }
  }

  const rows = useMemo(() => presets ?? [], [presets])

  return (
    <div>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          canCreate ? (
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => { setFormError(null); setEditing({ id: null, draft: emptyDraft() }) }}>
              {t(`new.${kind}`)}
            </Button>
          ) : undefined
        }
      />

      <div role="tablist" aria-label={t('title')} className="mb-4 flex gap-1 overflow-x-auto border-b border-[var(--border)]">
        {VISIBLE_KINDS.map((k) => (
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
            {t(`kinds.${k}`)}
          </button>
        ))}
      </div>

      {kind === 'website_layout' && (
        <p className="mb-4 rounded-xl bg-[var(--accent-subtle)] p-3 text-sm text-[var(--fg)]">
          {t('websiteHowTo')}{' '}
          <Link href="/console/website" className="underline">{t('openBuilder')}</Link>
        </p>
      )}
      {error && <div className="mb-4"><ErrorBox message={error} onRetry={load} /></div>}
      {!presets && !error && <p className="text-sm text-[var(--fg-muted)]">{ts('common.loading')}</p>}
      {presets && rows.length === 0 && <p className="py-10 text-center text-sm text-[var(--fg-muted)]">{t('empty')}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((preset) => (
          <Card key={preset.id} padding="sm" className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-[var(--fg)]">{preset.name}</p>
                {(preset.translations?.en?.name || preset.translations?.ar?.name) && (
                  <p className="truncate text-xs text-[var(--fg-muted)]">
                    {[preset.translations?.en?.name, preset.translations?.ar?.name].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <Badge variant={preset.is_active ? 'success' : 'secondary'}>{preset.is_active ? ts('templates.active') : ts('templates.inactive')}</Badge>
            </div>
            <Summary preset={preset} />
            <p className="text-xs text-[var(--fg-muted)]">
              {preset.business_types.length ? preset.business_types.map((v) => typeName(v)).join('، ') : ts('catalog.allTypes')}
            </p>
            <div className="mt-auto flex justify-end gap-2 pt-2">
              <Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleting(preset)}>
                {ts('common.delete')}
              </Button>
              <Button variant="secondary" size="sm" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => { setFormError(null); setEditing({ id: preset.id, draft: draftFrom(preset) }) }}>
                {ts('common.edit')}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t(`edit.${kind}`) : t(`new.${kind}`)} size="xl">
        {editing && draft && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label={t('name')} value={draft.name} onChange={(e) => setDraft({ name: e.target.value })} required />
              <Input label={ts('catalog.nameEn')} dir="ltr" value={draft.en} onChange={(e) => setDraft({ en: e.target.value })} />
              <Input label={ts('catalog.nameAr')} dir="rtl" value={draft.ar} onChange={(e) => setDraft({ ar: e.target.value })} />
            </div>
            <Textarea label={t('description')} rows={2} value={draft.description} onChange={(e) => setDraft({ description: e.target.value })} />

            {kind === 'working_hours' && <WeekEditor days={draft.days} onChange={(days) => setDraft({ days })} />}
            {kind === 'reservation_rules' &&
              (limits ? (
                <ReservationRulesForm values={draft.rules} inherited={{}} limits={limits} onChange={(rules) => setDraft({ rules })} />
              ) : (
                <p className="text-sm text-[var(--fg-muted)]">{ts('common.loading')}</p>
              ))}

            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium text-[var(--fg)]">{ts('catalog.businessTypes')}</legend>
              <p className="text-xs text-[var(--fg-muted)]">{ts('catalog.businessTypesHint')}</p>
              <div className="flex flex-wrap gap-2">
                {typeOptions.map(({ slug: v }) => (
                  <label key={v} className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={draft.business_types.includes(v)}
                      onChange={() =>
                        setDraft({ business_types: draft.business_types.includes(v) ? draft.business_types.filter((x) => x !== v) : [...draft.business_types, v] })
                      }
                    />
                    {typeName(v)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
              <Input label={ts('catalog.sortOrder')} type="number" min={0} value={draft.sort_order} onChange={(e) => setDraft({ sort_order: e.target.value })} />
              <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-[var(--fg)]">
                <input type="checkbox" checked={draft.is_active} onChange={(e) => setDraft({ is_active: e.target.checked })} />
                {ts('catalog.activeHint')}
              </label>
            </div>
            {formError && <ErrorBox message={formError} />}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)}>{ts('common.cancel')}</Button>
              <Button loading={saving} onClick={save}>{ts('common.save')}</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title={ts('common.delete')} size="sm">
        <p className="mb-4 text-sm text-[var(--fg-muted)]">{t('deleteConfirm', { name: deleting?.name ?? '' })}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>{ts('common.cancel')}</Button>
          <Button variant="destructive" loading={saving} onClick={confirmDelete}>{ts('common.delete')}</Button>
        </div>
      </Modal>
    </div>
  )
}
