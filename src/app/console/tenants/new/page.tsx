'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuthStore } from '@/stores'
import { isPlatformSuperuser } from '@/lib/platform-admin-access'
import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'
import { useProvisionTenant } from '@/hooks'
import { useBusinessTypeName, useBusinessTypeOptions, useBusinessTypes } from '@/hooks/useBusinessTypes'
import { CategoryPicker } from '@/components/business/CategoryPicker'
import { CategoryTags } from '@/components/business/CategoryTags'
import type { ChosenCategory } from '@/services/business-types.service'
import { useIdempotencyKeys, useSubmissionGuard } from '@/hooks/use-submission-guard'
import { tenantProvisioningService } from '@/services/tenant-provisioning.service'
import type { TenantBrandingConfig, TenantProvisionResult } from '@/types/provisioning'
import { PermissionGuard } from '@/components/auth/PermissionGuard'
import { AccessDenied } from '@/components/admin/AccessDenied'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { BrandingDefaultsStep } from '@/components/admin/tenant-provisioning/BrandingDefaultsStep'
import { getProvisionedTenantDisplay, getCreateFirstBranchHref, tenantStatusLabelKey } from '@/lib/provision-result-display'
import { scrollWizardToTop } from '@/lib/wizard-scroll'

// Reservations are each branch's own switch (lib/reservation-rule); the
// tenant flag is not offered here because it no longer decides anything.
const RESERVATIONS_FLAG = 'reservations.enabled'

const TOTAL_STEPS = 6

type WizardStep =
  | 'business-type'
  | 'capabilities'
  | 'branding'
  | 'feature-flags'
  | 'review'
  | 'provision'

const STEP_ORDER: WizardStep[] = [
  'business-type',
  'capabilities',
  'branding',
  'feature-flags',
  'review',
  'provision',
]

const STEP_LABEL_KEYS: Record<WizardStep, string> = {
  'business-type': 'businessTypeLabel',
  capabilities: 'capabilitiesAria',
  branding: 'brandingDefaultsLabel',
  'feature-flags': 'featureFlagsLabel',
  review: 'reviewLabel',
  provision: 'provisionLabel',
}

type TenantFormField = 'name' | 'description' | 'businessType' | 'color'
type FieldErrors = Partial<Record<TenantFormField, string>>

function groupFeatureFlags(flags: Record<string, boolean>): [string, { key: string; value: boolean }[]][] {
  const groups = new Map<string, { key: string; value: boolean }[]>()
  for (const [key, value] of Object.entries(flags)) {
    const prefix = key.split('.')[0] ?? 'other'
    const list = groups.get(prefix) ?? []
    list.push({ key, value })
    groups.set(prefix, list)
  }
  return Array.from(groups.entries())
}

function formatFlagGroup(prefix: string): string {
  return prefix.replace(/_/g, ' ')
}

function StepIndicator({ current, total }: { current: number; total: number }) {
  const t = useTranslations('console')
  return (
    <div className="flex items-center gap-2 mb-6"aria-label={t('stepOfTotalAria', { current, total })}>
      {Array.from({ length: total }, (_, i) => (
        <div
          key={i}
          className={`h-2 flex-1 rounded-full ${i < current ? 'bg-accent' : 'bg-[var(--border)]'}`}
        />
      ))}
      <span className="text-sm text-[var(--fg-muted)] whitespace-nowrap">
        {current}/{total}
      </span>
    </div>
  )
}

function ProvisionSuccessPanel({
  result,
  onBackToTenants,
  onCreateFirstBranch,
}: {
  result: TenantProvisionResult
  onBackToTenants: () => void
  onCreateFirstBranch: (tenantId: string) => void
}) {
  const t = useTranslations('console')
  const {
    name: responseName,
    slug: responseSlug,
    status,
    tenantId,
    slugMissing,
    isInactive,
  } = getProvisionedTenantDisplay(result)

  if (slugMissing) {
    return (
      <div aria-label={t('provisionErrorAria')}>
        <p className="text-[var(--warning-text)] font-semibold mb-2">{t('tenantProvisionedSuccessfully')}</p>
        <p className="text-sm text-[var(--danger-text)] mb-4">{t('provisionSlugMissingHint')}</p>
        {responseName ? (
          <dl className="space-y-3 text-sm mb-4">
            <div>
              <dt className="font-medium text-[var(--fg-muted)]">{t('nameLabel')}</dt>
              <dd>{responseName}</dd>
            </div>
          </dl>
        ) : null}
        <button
          type="button"
          onClick={onBackToTenants}
          className="mt-2 text-sm text-accent underline"
        >
          {t('backToTenantsLabel')}
        </button>
      </div>
    )
  }

  return (
    <div aria-label={t('provisionSuccessAria')}>
      <p className="text-[var(--success-text)] font-semibold mb-2">{t('tenantProvisionedSuccessfully')}</p>
      {isInactive ? (
        <p className="text-sm text-[var(--fg-muted)] mb-4"data-testid="provision-inactive-explanation">
          {t('provisionInactiveNoBranchExplanation')}
        </p>
      ) : null}
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="font-medium text-[var(--fg-muted)]">{t('nameLabel')}</dt>
          <dd data-testid="provisioned-tenant-name">{responseName ?? '—'}</dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--fg-muted)]">{t('slugLabel')}</dt>
          <dd data-testid="provisioned-tenant-slug"className="font-mono">
            {responseSlug}
          </dd>
        </div>
        {status ? (
          <div>
            <dt className="font-medium text-[var(--fg-muted)]">{t('statusColumnLabel')}</dt>
            <dd data-testid="provisioned-tenant-status">{t(tenantStatusLabelKey(status))}</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-6 flex flex-col sm:flex-row gap-3">
        {tenantId ? (
          <button
            type="button"
            data-testid="create-first-branch-cta"
            data-tenant-id={tenantId}
            onClick={() => onCreateFirstBranch(tenantId)}
            className="px-4 py-2 text-sm bg-accent text-white rounded-lg font-medium"
          >
            {t('createFirstBranchLabel')}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onBackToTenants}
          className="px-4 py-2 text-sm text-accent underline"
        >
          {t('backToTenantsLabel')}
        </button>
      </div>
    </div>
  )
}

/**
 * Only platform superusers create a business directly. Everyone else —
 * including owners whose first business was approved — files a registration
 * request that a superuser reviews (the backend enforces the same rule).
 */
export default function NewTenantPage() {
  const router = useRouter()
  const user = useAuthStore((s) => s.user)
  const authLoading = useAuthStore((s) => s.isLoading)
  const superuser = isPlatformSuperuser(user)
  useEffect(() => {
    if (!authLoading && !superuser) router.replace(BUSINESS_REQUEST_HREF)
  }, [authLoading, superuser, router])
  if (!superuser) return null
  return <NewTenantWizard />
}

const BUSINESS_REQUEST_HREF = '/business/register?another=1'

function NewTenantWizard() {
  const t = useTranslations('console')
  const router = useRouter()
  const { mutateAsync: provisionTenant } = useProvisionTenant()
  const provisionGuard = useSubmissionGuard('tenant-provision')
  const uploadKeys = useIdempotencyKeys()

  const wizardRef = useRef<HTMLElement>(null)
  const [stepIndex, setStepIndex] = useState(0)
  const currentStep = STEP_ORDER[stepIndex]

  useEffect(() => {
    scrollWizardToTop(wizardRef.current)
  }, [stepIndex])

  // Form state
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  // const [slug, setSlug] = useState('')
  const [businessType, setBusinessType] = useState('restaurant')
  const [categoryIds, setCategoryIds] = useState<number[]>([])
  const [capabilityOverrides, setCapabilityOverrides] = useState<Record<string, boolean>>({})
  const [branding, setBranding] = useState<TenantBrandingConfig>({})
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [featureFlagOverrides, setFeatureFlagOverrides] = useState<Record<string, boolean>>({})
  const [provisionResult, setProvisionResult] = useState<TenantProvisionResult | null>(null)
  const [validationErrors, setValidationErrors] = useState<string[]>([])
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  const typeName = useBusinessTypeName()
  const typeOptions = useBusinessTypeOptions()
  const { types: catalog } = useBusinessTypes()
  const chosenCategories: ChosenCategory[] = (catalog ?? []).flatMap((type) =>
    type.categories
      .filter((c) => categoryIds.includes(c.id))
      .map((c) => ({ id: c.id, slug: c.slug, name: c.name, businessType: type.slug, label: type.categoryLabel })),
  )

  const template = tenantProvisioningService.getTemplate(businessType)
  const preset = tenantProvisioningService.getCapabilityPreset(businessType)
  const generatedFlags = tenantProvisioningService.generateFeatureFlags(businessType, { ...capabilityOverrides, ...featureFlagOverrides })

  function clearFieldError(field: TenantFormField) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  function validateBusinessTypeStep(): FieldErrors {
    const errors: FieldErrors = {}
    if (!name.trim()) errors.name = t('tenantNameRequired')
    if (!description.trim()) errors.description = t('tenantDescriptionRequired')
    if (!typeOptions.some((type) => type.slug === businessType)) errors.businessType = t('businessTypeRequired')
    return errors
  }

  function validateBrandingStep(): FieldErrors {
    const errors: FieldErrors = {}
    if (!branding.primaryColor?.trim()) errors.color = t('colorRequired')
    return errors
  }

  function validateAllSteps(): FieldErrors {
    return { ...validateBusinessTypeStep(), ...validateBrandingStep() }
  }

  function applyFieldErrors(errors: FieldErrors) {
    setFieldErrors(errors)
    if (errors.name || errors.description || errors.businessType) {
      setStepIndex(STEP_ORDER.indexOf('business-type'))
      return
    }
    if (errors.color) {
      setStepIndex(STEP_ORDER.indexOf('branding'))
    }
  }

  function next() {
    setValidationErrors([])
    if (currentStep === 'business-type') {
      const errors = validateBusinessTypeStep()
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors)
        return
      }
      setFieldErrors((prev) => {
        const nextErrors = { ...prev }
        delete nextErrors.name
        delete nextErrors.description
        delete nextErrors.businessType
        return nextErrors
      })
    }
    if (currentStep === 'branding') {
      const errors = validateBrandingStep()
      if (Object.keys(errors).length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...errors }))
        return
      }
      setFieldErrors((prev) => {
        const nextErrors = { ...prev }
        delete nextErrors.color
        return nextErrors
      })
    }
    if (stepIndex < TOTAL_STEPS - 1) setStepIndex((s) => s + 1)
  }
  function back() {
    setValidationErrors([])
    if (stepIndex > 0) setStepIndex((s) => s - 1)
  }

  function handleProvision() {
    void provisionGuard.run(async ({ signal, isCurrent }) => {
      const stepErrors = validateAllSteps()
      if (Object.keys(stepErrors).length > 0) {
        applyFieldErrors(stepErrors)
        return
      }

      const req = {
        name: name.trim(),
        businessType,
        categoryIds,
        capabilityOverrides,
        branding,
        featureFlagOverrides,
        image: logoFile,
        description: description.trim(),
        imageIdempotencyKey: uploadKeys.keyFor('tenant-logo', logoFile),
        signal,
      }
      const validation = tenantProvisioningService.validateTenantConfiguration(req)
      if (!validation.valid) {
        setValidationErrors(validation.errors)
        return
      }
      const result = await provisionTenant(req)
      if (!isCurrent()) return
      if (result.success) uploadKeys.reset('tenant-logo')
      setProvisionResult(result)
    })
  }

  return (
    <ErrorBoundary feature="New Tenant">
    <PermissionGuard permission="tenant.manage"fallback={<AccessDenied />}>
    <main ref={wizardRef} aria-label={t('newTenantWizardAria')} className="p-6 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">{t('createNewTenantTitle')}</h1>
      <StepIndicator current={stepIndex + 1} total={TOTAL_STEPS} />

      <h2 className="text-lg font-semibold mb-4"aria-label={t('stepColonLabel', { label: t(STEP_LABEL_KEYS[currentStep]) })}>
        {t('stepNumberColonLabel', { number: stepIndex + 1, label: t(STEP_LABEL_KEYS[currentStep]) })}
      </h2>

      {/* Step 1 — Business Type */}
      {currentStep === 'business-type' && (
        <section aria-label={t('stepNumberColonLabel', { number: 1, label: t('businessTypeLabel') })}>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1"htmlFor="tenant-name">
              {t('tenantNameLabel')}{' '}
              <span className="text-xs font-normal text-[var(--fg-subtle)]">{t('requiredLabel')}</span>
            </label>
            <input
              id="tenant-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                clearFieldError('name')
              }}
              placeholder={t('tenantNamePlaceholder')}
              aria-invalid={fieldErrors.name ? true : undefined}
              aria-describedby={fieldErrors.name ? 'tenant-name-error' : undefined}
              className={`w-full border rounded-lg px-3 py-2 text-sm ${
                fieldErrors.name ? 'border-[var(--danger)]' : ''
              }`}
            />
            {fieldErrors.name ? (
              <p id="tenant-name-error"role="alert"className="text-xs text-[var(--danger-text)] mt-1">
                {fieldErrors.name}
              </p>
            ) : null}
          </div>
          <div className="mb-4">
            <label className="block text-sm font-medium mb-1"htmlFor="tenant-description">
              {t('tenantDescriptionLabel')}{' '}
              <span className="text-xs font-normal text-[var(--fg-subtle)]">{t('requiredLabel')}</span>
            </label>
            <textarea
              id="tenant-description"
              required
              value={description}
              onChange={(e) => {
                setDescription(e.target.value)
                clearFieldError('description')
              }}
              placeholder={t('tenantDescriptionPlaceholder')}
              rows={3}
              aria-invalid={fieldErrors.description ? true : undefined}
              aria-describedby={fieldErrors.description ? 'tenant-description-error' : undefined}
              className={`w-full border rounded-lg px-3 py-2 text-sm ${
                fieldErrors.description ? 'border-[var(--danger)]' : ''
              }`}
            />
            {fieldErrors.description ? (
              <p id="tenant-description-error"role="alert"className="text-xs text-[var(--danger-text)] mt-1">
                {fieldErrors.description}
              </p>
            ) : null}
          </div>
          {/* <div className="mb-4">
            <label className="block text-sm font-medium mb-1"htmlFor="tenant-slug">
              {t('slugLabel')}
            </label>
            <input
              id="tenant-slug"
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              placeholder={t('tenantSlugPlaceholder')}
              className="w-full border rounded-lg px-3 py-2 text-sm"
            />
            <p className="text-xs text-[var(--fg-muted)] mt-1">{t('slugCharsHint')}</p>
          </div> */}
          <div>
            <p className="block text-sm font-medium mb-2">
              {t('businessTypeLabel')}{' '}
              <span className="text-xs font-normal text-[var(--fg-subtle)]">{t('requiredLabel')}</span>
            </p>
            <div
              className={`grid grid-cols-2 gap-3 ${
                fieldErrors.businessType ? 'rounded-lg ring-1 ring-[var(--danger)] p-1 -m-1' : ''
              }`}
              aria-label={t('businessTypeSelectionAria')}
              aria-invalid={fieldErrors.businessType ? true : undefined}
              aria-describedby={fieldErrors.businessType ? 'tenant-business-type-error' : undefined}
            >
              {typeOptions.map(({ slug: bt }) => {
                const selected = businessType === bt
                return (
                <button
                  key={bt}
                  type="button"
                  onClick={() => {
                    setBusinessType(bt)
                    clearFieldError('businessType')
                  }}
                  data-selected={selected ? 'true' : 'false'}
                  className={`relative border rounded-lg p-3 text-sm text-start transition-colors ${
                    selected
                      ? 'border-accent bg-accent/5 font-semibold ring-2 ring-accent'
                      : 'border-[var(--border)]'
                  }`}
                  aria-pressed={selected}
                >
                  {selected ? (
                    <span className="absolute top-2 end-2 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-accent">
                      <Check className="w-3.5 h-3.5"aria-hidden="true"/>
                      {t('fontSelectedLabel')}
                    </span>
                  ) : null}
                  <span className="block pe-16">{typeName(bt)}</span>
                  <span className="block text-xs text-[var(--fg-muted)] mt-1 font-normal">
                    {tenantProvisioningService.getTemplate(bt).enabledCapabilities.join(', ')}
                  </span>
                </button>
                )
              })}
            </div>
            {fieldErrors.businessType ? (
              <p id="tenant-business-type-error"role="alert"className="text-xs text-[var(--danger-text)] mt-2">
                {fieldErrors.businessType}
              </p>
            ) : null}
          </div>
          <div className="mt-6">
            <CategoryPicker types={[businessType]} value={categoryIds} onChange={setCategoryIds} />
          </div>
        </section>
      )}

      {/* Step 2 — Capabilities */}
      {currentStep === 'capabilities' && (
        <section aria-label={t('stepNumberColonLabel', { number: 2, label: t('capabilitiesAria') })}>
          <p className="text-sm text-[var(--fg-muted)] mb-1">
            {t('requiredMenuOnlyHint')}
          </p>
          <p className="text-sm text-[var(--fg-muted)] mb-4">{t('reservationsPerBranchHint')}</p>
          <div className="mb-4">
            <p className="text-xs font-semibold text-[var(--fg-muted)] uppercase tracking-wide mb-2">{t('requiredLabel')}</p>
            {preset.required.filter((flag) => flag !== RESERVATIONS_FLAG).map((flag) => (
              <div key={flag} className="flex items-center gap-2 py-1 opacity-60">
                <input type="checkbox"checked readOnly aria-required="true"aria-label={flag} />
                <span className="text-sm">{flag === 'menu.enabled' ? t('menuCapabilityLabel') : flag}</span>
                <span className="text-xs text-[var(--fg-subtle)]">{t('alwaysOnParenthetical')}</span>
              </div>
            ))}
          </div>
          <div>
            <p className="text-xs font-semibold text-[var(--fg-muted)] uppercase tracking-wide mb-2">{t('optionalLabel')}</p>
            {Object.entries(preset.optional).filter(([flag]) => flag !== RESERVATIONS_FLAG).map(([flag, defaultVal]) => {
              const value = capabilityOverrides[flag] ?? defaultVal
              return (
                <div key={flag} className="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    id={`cap-${flag}`}
                    checked={value}
                    onChange={(e) =>
                      setCapabilityOverrides((prev) => ({ ...prev, [flag]: e.target.checked }))
                    }
                    aria-label={flag}
                  />
                  <label htmlFor={`cap-${flag}`} className="text-sm">{flag}</label>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Step 3 — Branding */}
      {currentStep === 'branding' && (
        <section aria-label={t('stepNumberColonLabel', { number: 3, label: t('brandingDefaultsLabel') })}>
          <p className="text-sm text-[var(--fg-muted)] mb-4">
            {t('defaultsDerivedFromTemplateHint', { type: typeName(businessType) })}
          </p>
          <BrandingDefaultsStep
            branding={branding}
            onChange={(next) => {
              setBranding(next)
              if (next.primaryColor?.trim()) clearFieldError('color')
            }}
            logoFile={logoFile}
            onLogoFileChange={setLogoFile}
            templateDefaults={template.brandingDefaults}
            colorError={fieldErrors.color}
          />
        </section>
      )}

      {/* Step 4 — Feature Flags */}
      {currentStep === 'feature-flags' && (
        <section aria-label={t('stepNumberColonLabel', { number: 4, label: t('featureFlagsLabel') })}>
          <p className="text-sm text-[var(--fg-muted)] mb-4">
            {t('fineTuneFeatureFlagsHint')}
          </p>
          <div className="space-y-5"data-testid="feature-flags-section">
            {groupFeatureFlags(generatedFlags).map(([prefix, items]) => (
              <fieldset key={prefix} className="rounded-xl border border-[var(--border)] p-4">
                <legend className="text-xs font-semibold uppercase tracking-wide text-[var(--fg-muted)] px-1">
                  {formatFlagGroup(prefix)}
                </legend>
                <div className="space-y-1 mt-1">
                  {items.map(({ key: flag, value: val }) => {
                    const override = featureFlagOverrides[flag]
                    const effective = override !== undefined ? override : val
                    return (
                      <div key={flag} className="flex items-center gap-2 py-1.5">
                        <input
                          type="checkbox"
                          id={`ff-${flag}`}
                          checked={effective}
                          onChange={(e) =>
                            setFeatureFlagOverrides((prev) => ({ ...prev, [flag]: e.target.checked }))
                          }
                          aria-label={flag}
                        />
                        <label htmlFor={`ff-${flag}`} className="text-sm font-mono break-all">
                          {flag}
                        </label>
                      </div>
                    )
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        </section>
      )}

      {/* Step 5 — Review */}
      {currentStep === 'review' && (
        <section aria-label={t('stepNumberColonLabel', { number: 5, label: t('reviewLabel') })}>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="font-medium text-[var(--fg-muted)]">{t('nameLabel')}</dt>
              <dd>{name || <span className="text-[var(--fg-subtle)]">{t('notSetLabel')}</span>}</dd>
            </div>
            {/* <div>
              <dt className="font-medium text-[var(--fg-muted)]">{t('slugLabel')}</dt>
              <dd className="font-mono">{slug || <span className="text-[var(--danger-text)]">{t('notSetLabel')}</span>}</dd>
            </div> */}
            <div>
              <dt className="font-medium text-[var(--fg-muted)]">{t('businessTypeLabel')}</dt>
              <dd>{typeName(businessType)}</dd>
            </div>
            <CategoryTags categories={chosenCategories} titleClassName="font-medium text-[var(--fg-muted)]" />
            <div>
              <dt className="font-medium text-[var(--fg-muted)]">{t('enabledCapabilitiesLabel')}</dt>
              <dd>{template.enabledCapabilities.join(', ')}</dd>
            </div>
            <div>
              <dt className="font-medium text-[var(--fg-muted)]">{t('primaryColorLabel')}</dt>
              <dd>{branding.primaryColor ?? template.brandingDefaults.primaryColor ?? '—'}</dd>
            </div>
            <div>
              <dt className="font-medium text-[var(--fg-muted)]">{t('logoUploadLabel')}</dt>
              <dd>{logoFile ? logoFile.name : '—'}</dd>
            </div>
            <div>
              <dt className="font-medium text-[var(--fg-muted)]">{t('featureFlagsLabel')}</dt>
              <dd>
                {Object.entries(generatedFlags)
                  .filter(([, v]) => v)
                  .map(([k]) => k)
                  .join(', ')}
              </dd>
            </div>
          </dl>
          {validationErrors.length > 0 && (
            <ul className="mt-4 space-y-1"aria-label={t('validationErrorsAria')}>
              {validationErrors.map((e) => (
                <li key={e} className="text-[var(--danger-text)] text-sm">• {e}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Step 6 — Provision */}
      {currentStep === 'provision' && (
        <section aria-label={t('stepNumberColonLabel', { number: 6, label: t('provisionLabel') })}>
          {!provisionResult ? (
            <>
              <p className="text-sm text-[var(--fg-muted)] mb-6">
                {t('readyToProvisionAsType', { name, type: typeName(businessType) })}
              </p>
              {validationErrors.length > 0 && (
                <ul className="mb-4 space-y-1"aria-label={t('validationErrorsAria')}>
                  {validationErrors.map((e) => (
                    <li key={e} className="text-[var(--danger-text)] text-sm">• {e}</li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                onClick={handleProvision}
                disabled={provisionGuard.locked}
                className="w-full bg-accent text-white py-2 rounded-lg font-medium disabled:opacity-50"
                aria-label={t('confirmProvisionAria')}
              >
                {provisionGuard.locked ? t('provisioningEllipsis') : t('provisionTenantLabel')}
              </button>
            </>
          ) : provisionResult.success ? (
            <ProvisionSuccessPanel
              result={provisionResult}
              onBackToTenants={() => router.push('/console/tenants')}
              onCreateFirstBranch={(tenantId) => {
                router.push(getCreateFirstBranchHref(tenantId))
              }}
            />
          ) : (
            <div aria-label={t('provisionErrorAria')}>
              <p className="text-[var(--danger-text)] font-semibold mb-2">{t('provisioningFailedLabel')}</p>
              <ul className="space-y-1">
                {provisionResult.errors?.map((e) => (
                  <li key={e} className="text-[var(--danger-text)] text-sm">• {e}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Navigation */}
      <div className="flex justify-between mt-8">
        <button
          type="button"
          onClick={back}
          disabled={stepIndex === 0}
          className="px-4 py-2 text-sm border rounded-lg disabled:opacity-40"
          aria-label={t('previousStepAria')}
        >
          {t('backLabel')}
        </button>
        {currentStep !== 'provision' ? (
          <button
            type="button"
            onClick={next}
            data-testid="wizard-next"
            className="px-4 py-2 text-sm bg-accent text-white rounded-lg"
            aria-label={t('nextStepAria')}
          >
            {t('nextLabel')}
          </button>
        ) : null}
      </div>
    </main>
  
    </PermissionGuard>
    </ErrorBoundary>
  )
}
