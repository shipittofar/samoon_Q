'use client'

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import toast from 'react-hot-toast'
import { Facebook, Globe, Instagram, Lock, Twitter, Youtube, type LucideIcon } from 'lucide-react'
import type { Tenant } from '@/types'
import { APP_URL } from '@/constants'
import { Card, ContactPhoneInput, PrefixInput } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { countryCodeOf } from '@/components/address/CitySelect'
import { DiscoverFacts } from '@/components/admin/DiscoverFacts'
import { BranchHoursEditor } from '@/components/admin/BranchHoursEditor'
import { Input, Textarea } from '@/components/ui/Input'
import { ImageUploader, EMPTY_IMAGE_FIELD, type ImageFieldValue } from '@/components/ImageUploader'
import { FixedValue, SettingsCard, ToggleCard } from '@/components/admin/tenant-settings-controls'
import { getApiErrorMessage } from '@/api/errors'
import { offeredModules } from '@/lib/business-modules'
import { persistableMediaUrl, uploadImageFields } from '@/lib/image-asset-write'
import { SOCIAL_PREFIX, WEBSITE_PREFIX, socialRest, websiteRest } from '@/lib/prefixed-input'
import type { TenantMediaWriteRequest } from '@/lib/tenant-media'
import {
  ADDRESS_CAPABILITY_KEYS,
  formFromTenant,
  formToSettingsPatch,
  formsEqual,
  savedGalleryValue,
  validateTenantForm,
  type ImageKey,
  type SocialKey,
  type TenantSettingsFormState,
} from '@/lib/tenant-settings-form'
import { getMarketplaceMeta } from '@/types/marketplace'
import { DEFAULT_UPLOAD_CONCURRENCY, runWithConcurrency } from '@/lib/upload-concurrency'
import { DirectUploadError } from '@/lib/upload-errors'
import { uploadService } from '@/services/upload.service'
import type { UploadPurpose } from '@/types/upload'
import { useUpdateTenantMedia } from '@/hooks'
import { useBusinessTypeOptions, useClassifyTenant } from '@/hooks/useBusinessTypes'
import { CategoryPicker } from '@/components/business/CategoryPicker'
import { useBranchHoursDraft } from '@/hooks/use-branch-hours-draft'
import { useIdempotencyKeys, useSubmissionGuard } from '@/hooks/use-submission-guard'
import { cn } from '@/utils'

const IMAGES: { key: ImageKey; asset: keyof TenantMediaWriteRequest; purpose: UploadPurpose; shape: string; wide: boolean }[] = [
  { key: 'logo', asset: 'image_asset_id', purpose: 'tenant_logo', shape: 'h-40', wide: false },
  { key: 'card', asset: 'discover_avatar_asset_id', purpose: 'tenant_discover_avatar', shape: 'h-40', wide: false },
  { key: 'cover', asset: 'discover_cover_asset_id', purpose: 'tenant_discover_cover', shape: 'aspect-video', wide: true },
  { key: 'hero', asset: 'hero_image_asset_id', purpose: 'tenant_hero', shape: 'aspect-video', wide: true },
]

const SOCIALS: { key: SocialKey; icon: LucideIcon; label: string }[] = [
  { key: 'instagram', icon: Instagram, label: 'businessEdit.links.instagram' },
  { key: 'twitter', icon: Twitter, label: 'businessEdit.links.twitter' },
  { key: 'facebook', icon: Facebook, label: 'facebookLabel' },
  { key: 'youtube', icon: Youtube, label: 'youtubeLabel' },
]

const TABS = ['basics', 'hours', 'appearance', 'public', 'modules'] as const
type Tab = (typeof TABS)[number]

const sameSet = <T,>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((v) => b.includes(v))

function isTab(value: string | null | undefined): value is Tab {
  return TABS.some((tab) => tab === value)
}

/**
 * Console editor for canonical Tenant.settings, the description and the
 * business's pictures, plus the opening hours of all branches. Name and slug
 * are fixed at registration; other branch fields are edited on each branch.
 *
 * Edits live in `draft` on top of what the server last returned, so switching
 * tabs or a background refetch never loses them. One bar saves every tab.
 */
export function TenantCanonicalSettingsForm({
  tenant,
  onSave,
  isPending,
  initialTab,
}: {
  tenant: Tenant
  onSave: (patch: Record<string, unknown>) => void | Promise<unknown>
  isPending: boolean
  /** From `?tab=`; anything unknown opens the first tab. */
  initialTab?: string | null
}) {
  const t = useTranslations('console')
  const te = useTranslations('console.businessEdit')
  const tCaps = useTranslations('address.capabilities')
  const baseId = useId()
  const { mutateAsync: saveMedia, isPending: mediaPending } = useUpdateTenantMedia(tenant.id)
  const saveGuard = useSubmissionGuard(`tenant-settings:${tenant.id}`)
  const uploadKeys = useIdempotencyKeys()

  const initial = useMemo(() => formFromTenant(tenant), [tenant])
  const [draft, setDraft] = useState<TenantSettingsFormState | null>(null)
  const form = draft ?? initial
  const formDirty = draft !== null && !formsEqual(draft, initial)
  const hours = useBranchHoursDraft(tenant.id)
  // A business is where its main branch is.
  const mainBranch = hours.rows.find((row) => row.branch.isDefault) ?? hours.rows[0]
  const country = countryCodeOf(mainBranch?.branch.location?.country)
  // Types and categories are saved together: a category must fit one of the types.
  const { mutateAsync: classify, isPending: classifying } = useClassifyTenant(tenant.id)
  const savedKind = useMemo(
    () => ({ types: tenant.businessTypes, categories: (tenant.categories ?? []).map((c) => c.id) }),
    [tenant.businessTypes, tenant.categories],
  )
  const [kindDraft, setKindDraft] = useState<typeof savedKind | null>(null)
  const kind = kindDraft ?? savedKind
  const kindDirty = kindDraft !== null && !(sameSet(kind.types, savedKind.types) && sameSet(kind.categories, savedKind.categories))
  const kindInvalid = kindDirty && kind.types.length === 0
  const typeOptions = useBusinessTypeOptions(savedKind.types)
  const dirty = formDirty || hours.dirty || kindDirty
  const errors = formDirty ? validateTenantForm(form, initial) : []
  const [showErrors, setShowErrors] = useState(false)
  const emailError = showErrors && errors.includes('email')
  const saving = saveGuard.locked || isPending || mediaPending || classifying

  const [tab, setTab] = useState<Tab>(isTab(initialTab) ? initialTab : 'basics')
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({})
  const gallerySeq = useRef(0)

  function patch(change: Partial<TenantSettingsFormState>) {
    setDraft((prev) => ({ ...(prev ?? initial), ...change }))
  }

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // After a refused save, bring the first wrong field into view once its tab is on screen.
  const [focusId, setFocusId] = useState<string | null>(null)
  useEffect(() => {
    if (!focusId) return
    const field = document.getElementById(focusId)
    field?.focus({ preventScroll: true })
    field?.scrollIntoView({ block: 'center' })
    setFocusId(null)
  }, [focusId])

  function discard() {
    setDraft(null)
    setKindDraft(null)
    hours.discard()
    setShowErrors(false)
  }

  function changeGalleryImage(id: string, next: ImageFieldValue) {
    patch({
      gallery: next.cleared
        ? form.gallery.filter((item) => item.id !== id)
        : form.gallery.map((item) => (item.id === id ? { ...item, field: next } : item)),
    })
  }

  function addGalleryImage(next: ImageFieldValue) {
    if (!next.file) return
    gallerySeq.current += 1
    patch({ gallery: [...form.gallery, { id: `new-${gallerySeq.current}`, field: next }] })
  }

  async function saveForm(signal: AbortSignal, isCurrent: () => boolean) {
    const media: TenantMediaWriteRequest = await uploadImageFields(
      IMAGES.map(({ key, asset, purpose }) => ({
        key: asset,
        field: form.images[key],
        purpose,
        idempotencyKey: uploadKeys.keyFor(`tenant-${key}`, form.images[key].file),
      })),
      { tenantId: tenant.id, entityType: 'tenant', entityId: tenant.id, signal },
    )
    if (!isCurrent()) return

    const galleryResults = await runWithConcurrency(
      form.gallery.map((item) => ({
        id: item.id,
        run: async (uploadSignal) => {
          if (!item.field.file) return savedGalleryValue(item)
          const ready = await uploadService.uploadFile({
            file: item.field.file,
            purpose: 'website_media',
            tenantId: tenant.id,
            entityType: 'tenant',
            entityId: tenant.id,
            signal: uploadSignal,
            idempotencyKey: uploadKeys.keyFor(`tenant-gallery-${item.id}`, item.field.file),
          })
          const src = persistableMediaUrl(ready.url)
          return src ? { asset_id: ready.assetId, src } : { asset_id: ready.assetId }
        },
      })),
      { limit: DEFAULT_UPLOAD_CONCURRENCY, signal },
    )
    const failed = galleryResults.find((result) => result.status === 'rejected')
    if (failed) throw failed.error ?? new Error('upload_failed')
    const gallery = galleryResults.flatMap((result) => (result.value ? [result.value] : []))
    if (!isCurrent()) return

    if (Object.keys(media).length > 0) await saveMedia(media)
    await onSave(formToSettingsPatch(form, initial, tenant, gallery))
    uploadKeys.reset()
  }

  function handleSave() {
    if (errors.length > 0) {
      setShowErrors(true)
      setTab('basics')
      setFocusId('tenant-contact-email')
      return
    }
    if (kindInvalid) {
      setTab('basics')
      return
    }
    if (hours.invalidBranchId) {
      setTab('hours')
      setFocusId(`branch-hours-${hours.invalidBranchId}`)
      return
    }
    void saveGuard.run(async ({ signal, isCurrent }) => {
      try {
        if (kindDirty) {
          await classify({ businessTypes: kind.types, categoryIds: kind.categories })
          if (!isCurrent()) return
          setKindDraft(null)
        }
        if (formDirty) {
          await saveForm(signal, isCurrent)
          if (!isCurrent()) return
          setDraft(null)
          setShowErrors(false)
        }
        await hours.save()
        if (!isCurrent()) return
        toast.success(te('saved'))
      } catch (err) {
        if (!isCurrent()) return
        toast.error(
          err instanceof DirectUploadError ? t(err.uploadError.messageKey) : getApiErrorMessage(err, te('saveFailed')),
        )
      }
    })
  }

  const tabsWithErrors: Partial<Record<Tab, boolean>> = { basics: emailError || kindInvalid, hours: hours.invalidBranchId !== null }

  function onTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl'
    const step = e.key === 'ArrowRight' ? (rtl ? -1 : 1) : e.key === 'ArrowLeft' ? (rtl ? 1 : -1) : 0
    const at = TABS.indexOf(tab)
    const next =
      e.key === 'Home' ? TABS[0] : e.key === 'End' ? TABS[TABS.length - 1] : step ? TABS[(at + step + TABS.length) % TABS.length] : null
    if (!next) return
    e.preventDefault()
    setTab(next)
    tabRefs.current[next]?.focus()
  }

  const publicAddress = `${APP_URL}/${tenant.slug}`.replace(/^https?:\/\//, '')

  return (
    <div>
      <div
        role="tablist"
        aria-label={te('sectionsAria')}
        onKeyDown={onTabKeyDown}
        className="scrollbar-hide mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]"
      >
        {TABS.map((key) => (
          <button
            key={key}
            ref={(el) => {
              tabRefs.current[key] = el
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${key}`}
            aria-selected={tab === key}
            aria-controls={`${baseId}-panel`}
            tabIndex={tab === key ? 0 : -1}
            onClick={(e) => {
              setTab(key)
              e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
            }}
            className={cn(
              '-mb-px inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors sm:px-4',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]',
              tab === key ? 'border-[var(--accent)] text-[var(--fg)]' : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]',
            )}
          >
            {te(`tabs.${key}`)}
            {tabsWithErrors[key] && (
              <span className="h-2 w-2 rounded-full bg-[var(--danger)]">
                <span className="sr-only">{te('tabHasError')}</span>
              </span>
            )}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${tab}`} className="space-y-4">
        {tab === 'basics' && (
          <>
            <SettingsCard title={te('identity.title')}>
              <dl className="grid gap-3 sm:grid-cols-2">
                <FixedValue label={t('businessNameLabel')} value={tenant.name} />
                <FixedValue label={te('identity.pageAddress')} value={publicAddress} ltr />
              </dl>
              <p className="mb-5 mt-2 flex items-start gap-1.5 text-xs text-[var(--fg-muted)]">
                <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                {te('identity.lockedHint')}
              </p>
              <Textarea
                id="tenant-edit-description"
                label={t('tenantDescriptionLabel')}
                hint={te('identity.descriptionHint')}
                placeholder={t('tenantDescriptionPlaceholder')}
                rows={3}
                value={form.description}
                onChange={(e) => patch({ description: e.target.value })}
              />
            </SettingsCard>

            <SettingsCard title={te('kind.title')} hint={te('kind.hint')}>
              <fieldset className="mb-5">
                <legend className="mb-2 text-sm font-medium text-[var(--fg)]">{te('kind.types')}</legend>
                <div className="flex flex-wrap gap-2">
                  {typeOptions.map(({ slug, name }) => {
                    const on = kind.types.includes(slug)
                    return (
                      <button
                        key={slug}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setKindDraft({ ...kind, types: on ? kind.types.filter((type) => type !== slug) : [...kind.types, slug] })
                        }
                        className={cn(
                          'inline-flex min-h-10 items-center rounded-xl border px-3.5 py-2 text-sm transition-colors',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                          on
                            ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] font-medium text-[var(--accent-text)]'
                            : 'border-[var(--border)] text-[var(--fg-secondary)] hover:bg-[var(--card-hover)]',
                        )}
                      >
                        {name}
                      </button>
                    )
                  })}
                </div>
                {kindInvalid && <p role="alert" className="mt-1.5 text-xs text-[var(--danger-text)]">{te('kind.needType')}</p>}
              </fieldset>
              <CategoryPicker types={kind.types} value={kind.categories} onChange={(categories) => setKindDraft({ ...kind, categories })} />
            </SettingsCard>

            <SettingsCard title={te('contact.title')} hint={te('contact.hint')}>
              <div className="grid gap-4 sm:grid-cols-2">
                <ContactPhoneInput
                  id="tenant-contact-phone"
                  label={t('contactPhoneLabel')}
                  country={country}
                  value={form.contactPhone}
                  onChange={(contactPhone) => patch({ contactPhone })}
                />
                <Input
                  id="tenant-contact-email"
                  type="email"
                  autoComplete="off"
                  label={t('contactEmailLabel')}
                  value={form.contactEmail}
                  error={emailError ? te('errors.email') : undefined}
                  onChange={(e) => patch({ contactEmail: e.target.value })}
                />
              </div>
            </SettingsCard>

            <SettingsCard
              title={te('delivery.title')}
              hint={te('delivery.hint')}
              action={
                <Link href="/console/branches" className="text-sm font-medium text-[var(--accent-text)] hover:underline">
                  {te('delivery.branchesLink')}
                </Link>
              }
            >
              <div className="grid gap-3 sm:grid-cols-2">
                {ADDRESS_CAPABILITY_KEYS.map((key) => (
                  <ToggleCard
                    key={key}
                    label={tCaps(key)}
                    checked={form.capabilities[key]}
                    onChange={(on) => patch({ capabilities: { ...form.capabilities, [key]: on } })}
                  />
                ))}
              </div>
            </SettingsCard>
          </>
        )}

        {tab === 'hours' && <BranchHoursEditor draft={hours} />}

        {tab === 'appearance' && (
          <>
            <SettingsCard title={te('images.title')} hint={te('images.hint')}>
              <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                {IMAGES.map(({ key, purpose, shape, wide }) => (
                  <ImageUploader
                    key={key}
                    id={`tenant-${key}`}
                    variant="tile"
                    tileClassName={shape}
                    className={wide ? 'col-span-2 sm:col-span-1' : undefined}
                    label={te(`images.${key}`)}
                    hint={te(`images.${key}Hint`)}
                    value={form.images[key]}
                    onChange={(next) => patch({ images: { ...form.images, [key]: next } })}
                    purpose={purpose}
                  />
                ))}
              </div>
            </SettingsCard>
          </>
        )}

        {tab === 'public' && (
          <>
            <SettingsCard title={te('intro.title')} hint={te('intro.hint')}>
              <div className="space-y-4">
                <Input
                  id="tenant-tagline"
                  label={t('taglineLabel')}
                  hint={te('intro.taglineHint')}
                  maxLength={120}
                  value={form.tagline}
                  onChange={(e) => patch({ tagline: e.target.value })}
                />
                <Textarea
                  id="tenant-story"
                  label={te('intro.story')}
                  rows={5}
                  value={form.story}
                  onChange={(e) => patch({ story: e.target.value })}
                />
              </div>
            </SettingsCard>

            <SettingsCard title={te('gallery.title')} hint={te('gallery.hint')}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {form.gallery.map((item, index) => (
                  <ImageUploader
                    key={item.id}
                    id={`tenant-gallery-${item.id}`}
                    variant="tile"
                    tileClassName="aspect-[4/3]"
                    uploadLabel={te('gallery.imageN', { number: index + 1 })}
                    value={item.field}
                    onChange={(next) => changeGalleryImage(item.id, next)}
                    purpose="website_media"
                  />
                ))}
                <ImageUploader
                  id="tenant-gallery-add"
                  variant="tile"
                  tileClassName="aspect-[4/3]"
                  uploadLabel={t('addGalleryImageLabel')}
                  value={EMPTY_IMAGE_FIELD}
                  onChange={addGalleryImage}
                  purpose="website_media"
                />
              </div>
            </SettingsCard>

            <SettingsCard title={te('links.title')} hint={te('links.hint')}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <PrefixInput
                    id="tenant-website"
                    label={t('websiteLabel')}
                    prefix={WEBSITE_PREFIX}
                    icon={<Globe className="h-4 w-4" aria-hidden="true" />}
                    placeholder="example.com"
                    inputMode="url"
                    value={form.website}
                    onChange={(text) => patch({ website: websiteRest(text) })}
                  />
                </div>
                {SOCIALS.map(({ key, icon: Icon, label }) => (
                  <PrefixInput
                    key={key}
                    id={`tenant-${key}`}
                    label={t(label)}
                    prefix={SOCIAL_PREFIX}
                    icon={<Icon className="h-4 w-4" aria-hidden="true" />}
                    placeholder="username"
                    value={form.social[key]}
                    onChange={(text) => patch({ social: { ...form.social, [key]: socialRest(text) } })}
                  />
                ))}
              </div>
            </SettingsCard>

            <DiscoverFacts listing={getMarketplaceMeta(tenant.settings)} />
          </>
        )}

        {tab === 'modules' && (
          <>
            <SettingsCard title={te('modules.title')} hint={te('modules.hint')}>
              <div className="grid gap-3 sm:grid-cols-2">
                {offeredModules(tenant, initial.modules).map(({ key }) => (
                  <ToggleCard
                    key={key}
                    label={te(`modules.${key}`)}
                    hint={te(`modules.${key}Hint`)}
                    checked={form.modules[key]}
                    onChange={(on) => patch({ modules: { ...form.modules, [key]: on } })}
                  />
                ))}
              </div>
            </SettingsCard>
            <SettingsCard
              title={te('notifications.title')}
              hint={te('notifications.hint')}
              action={
                <Link href="/console/notifications" className="text-sm font-medium text-[var(--accent-text)] hover:underline">
                  {te('notifications.link')}
                </Link>
              }
            />
          </>
        )}
      </div>

      {(dirty || saving) && (
        <div className="sticky bottom-0 z-20 pb-4 pt-6">
          <Card padding="none" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-lg">
            <p role="status" className="text-sm font-medium text-[var(--fg)]">
              {saving ? t('savingEllipsis') : te('unsaved')}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" disabled={saving} onClick={discard}>
                {te('discard')}
              </Button>
              <Button type="button" loading={saving} onClick={handleSave}>
                {t('saveChanges')}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
