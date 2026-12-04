'use client'

/**
 * Website builder: apply a ready-made design (theme, sections, section styles,
 * hero layout, navigation order) to the draft — the owner's texts and photos
 * stay as they are, and nothing is saved until they save. Platform superusers
 * also get "Save design as preset", which offers the current design to owners.
 */
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { BookmarkPlus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { ErrorBox } from '@/components/superadmin/shared'
import { useAuthStore } from '@/stores'
import { isPlatformSuperuser } from '@/lib/platform-admin-access'
import { apiErrorMessage } from '@/services/superadmin.service'
import { presetAdminService, type WebsiteDesign } from '@/services/presets.service'
import type { HomepageLayout } from '@/types/website-builder'
import { PresetPicker } from './PresetPicker'

const DESIGN_KEYS = ['brandTheme', 'theme', 'heroConfig', 'sectionTemplates', 'sections', 'navItems'] as const

/** The design-only part of a layout (the server strips anything else too). */
export function designOf(layout: HomepageLayout): WebsiteDesign {
  const design: Record<string, unknown> = {}
  for (const key of DESIGN_KEYS) if (layout[key] !== undefined) design[key] = layout[key]
  return design as WebsiteDesign
}

/** Apply a design to a layout: only design keys change; hero images/videos stay. */
export function applyDesign(layout: HomepageLayout, design: WebsiteDesign): Partial<HomepageLayout> {
  const patch: Partial<HomepageLayout> = {}
  if (design.brandTheme) patch.brandTheme = design.brandTheme
  if (design.theme) patch.theme = { ...layout.theme, ...design.theme }
  if (design.sectionTemplates) patch.sectionTemplates = { ...layout.sectionTemplates, ...design.sectionTemplates }
  if (design.sections?.length) patch.sections = design.sections
  if (design.navItems?.length) patch.navItems = design.navItems
  if (design.heroConfig) patch.heroConfig = { ...(layout.heroConfig ?? {}), ...design.heroConfig } as HomepageLayout['heroConfig']
  return patch
}

export function WebsiteDesignPresets({
  layout,
  onApply,
}: {
  layout: HomepageLayout
  onApply: (patch: Partial<HomepageLayout>) => void
}) {
  const t = useTranslations('presets')
  const ts = useTranslations('superadmin')
  const superuser = isPlatformSuperuser(useAuthStore((s) => s.user))
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  const save = async () => {
    if (!name.trim()) {
      setError(`${t('name')}: ${ts('common.required')}`)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await presetAdminService.create('website_layout', {
        name: name.trim(), description: '', translations: {}, business_types: [], is_active: true, sort_order: 0,
        data: designOf(layout),
      })
      setSaved(name.trim())
      setOpen(false)
      setName('')
    } catch (err) {
      setError(apiErrorMessage(err, ts('common.error')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mb-4 space-y-2">
      <PresetPicker kind="website_layout" onApply={(preset) => onApply(applyDesign(layout, preset.data))} />
      {superuser && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" leftIcon={<BookmarkPlus className="h-4 w-4" />} onClick={() => { setError(null); setOpen(true) }}>
            {t('saveDesign')}
          </Button>
          {saved && <span role="status" className="text-xs text-[var(--success-text)]">{t('designSaved', { name: saved })}</span>}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t('saveDesign')} description={t('saveDesignHint')} size="sm">
        <div className="space-y-3">
          <Input label={t('name')} value={name} onChange={(e) => setName(e.target.value)} required />
          {error && <ErrorBox message={error} />}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>{ts('common.cancel')}</Button>
            <Button loading={saving} onClick={save}>{ts('common.save')}</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
