'use client'

/**
 * The fields of a branch, section by section. The create wizard, the edit page
 * and the in-place editors of the branch page all show these same sections.
 */

import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Check, MapPin } from 'lucide-react'
import { ChoiceRow, FixedValue, SettingsCard, ToggleCard } from '@/components/admin/tenant-settings-controls'
import { WeekHoursFields } from '@/components/admin/branch/WeekHoursFields'
import { CountrySelect } from '@/components/address/CountrySelect'
import { CitySelect, ProvinceSelect, TimeZoneSelect, countryCodeOf, useProvinces } from '@/components/address/CitySelect'
import { MapSelector } from '@/components/address/MapSelector'
import { ServiceAreaEditor } from '@/components/console/ServiceAreaEditor'
import { ImageUploader } from '@/components/ImageUploader'
import { PresetPicker } from '@/components/presets/PresetPicker'
import { Button } from '@/components/ui/Button'
import { ContactPhoneInput } from '@/components/ui/ContactPhoneInput'
import { Input, Textarea } from '@/components/ui/Input'
import { COUNTRIES } from '@/data/countries'
import { useReverseGeocode } from '@/hooks'
import type { BranchFormChange } from '@/hooks/use-branch-edit'
import { mergeCatalogOptions } from '@/lib/branch-catalog'
import { useAmenities } from '@/hooks/useAmenities'
import { amenityKeyOf } from '@/services/amenities.service'
import { checkoutConfigKeyToWire } from '@/lib/checkout-options'
import { parseMapCoordinates } from '@/lib/coordinates'
import { MENU_LANGUAGES } from '@/lib/menu-language'
import { CategoryPicker } from '@/components/business/CategoryPicker'
import { useCategoryNames } from '@/hooks/useBusinessTypes'
import type { ChosenCategory } from '@/services/business-types.service'
import { cn } from '@/utils'
import { roundCoordinate, type BranchFormErrors, type BranchFormState, type BranchSection } from '@/types/branch-form'
import { useBranchLabels } from './branch-labels'

export type { BranchFormState, BranchCreateStep } from '@/types/branch-form'
export {
  validateBranchForm,
  validateBranchCreateForm,
  validateBranchCreateStep,
  defaultBranchFormBusinessHours,
  EMPTY_BRANCH_FORM,
  branchFormToWriteRequest,
  branchFormToCreateRequest,
  branchToFormInput,
} from '@/types/branch-form'

const selectClass =
  'h-[2.625rem] w-full rounded-xl border border-[var(--border-input)] bg-[var(--input-bg)] px-3 text-sm text-[var(--fg)] focus:border-[var(--focus-ring)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40 disabled:cursor-not-allowed disabled:opacity-50'

export interface BranchFieldsProps {
  form: BranchFormState
  onChange: (change: BranchFormChange) => void
  errors?: BranchFormErrors
  /** The business's types: only their categories and amenities are offered. */
  businessTypes?: string[]
  /** What the branch shows while it has no categories of its own. */
  businessCategories?: ChosenCategory[]
  /** A new branch may be made the default here; later that has its own button. */
  creating?: boolean
  /** The branch's price currency, once it exists. */
  currency?: string
}

/** Sections as cards, one under the other. */
export function BranchFormFields({ sections, ...props }: BranchFieldsProps & { sections: readonly BranchSection[] }) {
  const t = useTranslations('console.branchEdit')
  return (
    <div className="space-y-4">
      {sections.map((section) => (
        <SettingsCard key={section} title={t(`${section}.title`)} hint={t(`${section}.hint`)}>
          <BranchSectionFields section={section} {...props} />
        </SettingsCard>
      ))}
    </div>
  )
}

/** The fields of one section, without a card around them. */
export function BranchSectionFields({ section, ...props }: BranchFieldsProps & { section: BranchSection }) {
  const Fields = SECTION_FIELDS[section]
  return <Fields {...props} />
}

const SECTION_FIELDS: Record<BranchSection, (props: BranchFieldsProps) => ReactNode> = {
  basics: BasicsFields,
  contact: ContactFields,
  location: LocationFields,
  serviceArea: ServiceAreaFields,
  hours: HoursFields,
  ordering: OrderingFields,
  payments: PaymentFields,
  delivery: DeliveryFields,
  reservations: ReservationFields,
  images: ImageFields,
  features: FeatureFields,
}

function useFieldError(errors: BranchFormErrors | undefined) {
  const t = useTranslations('console')
  return (field: keyof BranchFormErrors) => {
    const key = errors?.[field]
    return key ? t(key) : undefined
  }
}

/** Label and error around one of the pickers that only take an id. */
function Picker({ id, label, error, hint, required, children }: {
  id: string
  label: string
  error?: string
  hint?: string
  required?: boolean
  children: ReactNode
}) {
  const note = error ?? hint
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-[var(--fg)]">
        {label}
        {required && <span className="ms-1 text-[var(--danger)]" aria-hidden="true">*</span>}
      </label>
      {children}
      {note && <p className={cn('text-xs', error ? 'text-[var(--danger-text)]' : 'text-[var(--fg-muted)]')}>{note}</p>}
    </div>
  )
}

function BasicsFields({ form, onChange, errors, creating, currency }: BranchFieldsProps) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit')
  const error = useFieldError(errors)
  const labels = useBranchLabels()
  const languages: string[] = [...MENU_LANGUAGES]
  if (form.language && !languages.includes(form.language)) languages.push(form.language)

  return (
    <div className="space-y-5">
      <Input
        id="branch-name"
        required
        label={t('nameLabel')}
        placeholder={t('downtownBranchPlaceholder')}
        value={form.name}
        error={error('name')}
        onChange={(e) => onChange({ name: e.target.value })}
      />
      <Textarea
        id="branch-description"
        dir="auto"
        rows={3}
        label={t('descriptionLabel')}
        value={form.description}
        onChange={(e) => onChange({ description: e.target.value })}
      />
      <ChoiceRow
        legend={te('basics.type')}
        value={form.type}
        options={[
          { value: 'physical', label: te('basics.physical') },
          { value: 'mobile', label: te('basics.mobile') },
        ]}
        onChange={(type) => onChange({ type: type as BranchFormState['type'] })}
      />
      <ChoiceRow
        legend={te('basics.language')}
        value={form.language}
        options={languages.map((code) => ({ value: code, label: labels.language(code) }))}
        onChange={(language) => onChange({ language })}
      />
      {currency && (
        <div>
          <dl>
            <FixedValue label={t('currencyLabel')} value={labels.currency(currency)} />
          </dl>
          <p className="mt-2 text-xs text-[var(--fg-muted)]">{te('basics.currencyHint')}</p>
        </div>
      )}
      <ToggleCard
        label={te('basics.visible')}
        hint={te('basics.visibleHint')}
        checked={form.marketplaceVisible}
        onChange={(marketplaceVisible) => onChange({ marketplaceVisible })}
      />
      {creating && (
        <ToggleCard label={t('defaultBranchLabel')} checked={form.isDefault} onChange={(isDefault) => onChange({ isDefault })} />
      )}
    </div>
  )
}

function ContactFields({ form, onChange, errors }: BranchFieldsProps) {
  const t = useTranslations('console')
  const error = useFieldError(errors)
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <ContactPhoneInput
        id="branch-phone_number"
        label={t('phoneLabel')}
        country={countryCodeOf(form.country)}
        value={form.phone_number}
        error={error('phone_number')}
        onChange={(phone_number) => onChange({ phone_number })}
      />
      <Input
        id="branch-email"
        type="email"
        autoComplete="off"
        label={t('emailLabel')}
        value={form.email}
        error={error('email')}
        onChange={(e) => onChange({ email: e.target.value })}
      />
      <div className="sm:col-span-2">
        <Input
          id="branch-website"
          type="url"
          label={t('websiteLabel')}
          placeholder="https://example.com"
          value={form.website}
          error={error('website')}
          onChange={(e) => onChange({ website: e.target.value })}
        />
      </div>
    </div>
  )
}

interface FoundAddress {
  address: string
  city: string
  /** The listed city the pin is in (the backend matches the map's name to it). */
  cityId: number | null
  province: string
  country: string
  postalCode: string
}

/** The found place as form values. The city's time zone comes when it is picked from the list. */
function foundToForm(found: FoundAddress): Partial<BranchFormState> {
  const code = countryCodeOf(found.country)
  return {
    address: found.address,
    ...(found.city && { city: found.city, cityId: found.cityId, province: found.province }),
    ...(code && { country: COUNTRIES.find((c) => c.code === code)?.name ?? found.country }),
    ...(found.postalCode && { postalCode: found.postalCode }),
  }
}

function LocationFields({ form, onChange, errors }: BranchFieldsProps) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit.location')
  const error = useFieldError(errors)
  // Cities are listed per province once one is chosen.
  const { data: provinces = [] } = useProvinces(countryCodeOf(form.country))
  const province = form.province ?? ''
  const provinceCode = provinces.find((p) => p.code === province || p.canonical === province || p.name === province)?.code
  const reverseGeocode = useReverseGeocode()
  const [found, setFound] = useState<FoundAddress | null>(null)
  const hasPin = parseMapCoordinates(form.latitude, form.longitude) !== null

  function movePin({ latitude, longitude }: { latitude: number; longitude: number }) {
    const point = { latitude: roundCoordinate(latitude), longitude: roundCoordinate(longitude) }
    // The pin moves at once; the address lookup may be slow or fail. Moving it
    // also ends an earlier "this is the exact place".
    onChange({ ...point, locationVerifiedAt: null })
    setFound(null)
    reverseGeocode.mutate(point, {
      onSuccess: (result) => {
        const next: FoundAddress = {
          address: result.formatted_address || [result.building_number, result.street].filter(Boolean).join(' '),
          city: result.city ?? '',
          cityId: result.city_id ?? null,
          province: result.province ?? '',
          country: result.country ?? '',
          postalCode: result.postal_code ?? '',
        }
        if (!next.address) return
        setFound(next)
        // Filled in by itself only while nothing was written yet.
        onChange((current) => (current.address.trim() || current.city.trim() ? {} : foundToForm(next)))
      },
    })
  }

  return (
    <div className="space-y-5">
      <MapSelector latitude={form.latitude} longitude={form.longitude} onChange={movePin} />

      {found && found.address !== form.address && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-subtle)] px-4 py-3"
        >
          <p className="min-w-0 flex-1 basis-60 text-sm text-[var(--fg)]">
            <span className="block text-xs text-[var(--fg-muted)]">{te('foundLabel')}</span>
            <bdi>{found.address}</bdi>
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={() => onChange(foundToForm(found))}>
            {te('useFound')}
          </Button>
        </div>
      )}

      {hasPin && (
        <div className="flex flex-wrap items-center justify-between gap-3" data-testid="pin-verification">
          {form.locationVerifiedAt ? (
            <p className="inline-flex items-center gap-1.5 text-sm text-[var(--success-text)]">
              <Check className="h-4 w-4" aria-hidden="true" />
              {t('serviceArea.pinVerified')}
            </p>
          ) : (
            <p className="min-w-0 flex-1 basis-60 text-sm text-[var(--warning-text)]">{t('serviceArea.pinUnverified')}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {!form.locationVerifiedAt && (
              <Button type="button" variant="secondary" size="sm" onClick={() => onChange({ locationVerifiedAt: new Date().toISOString() })}>
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {t('serviceArea.confirmPin')}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFound(null)
                onChange({ latitude: null, longitude: null, locationVerifiedAt: null })
              }}
            >
              {te('removePin')}
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Picker id="branch-country" label={t('countryLabel')} required error={error('country')}>
          <CountrySelect
            id="branch-country"
            value={form.country}
            // Another country: its own provinces and cities are listed.
            onChange={(country) =>
              onChange((current) =>
                countryCodeOf(country) === countryCodeOf(current.country) ? { country } : { country, province: '', city: '', cityId: null },
              )
            }
            className={selectClass}
          />
        </Picker>
        <Picker id="branch-province" label={te('provinceLabel')}>
          <ProvinceSelect
            id="branch-province"
            country={form.country}
            value={province}
            onChange={(picked) => {
              if (!picked || picked.code === provinceCode) return
              onChange({ province: picked.canonical, city: '', cityId: null })
            }}
            className={selectClass}
          />
        </Picker>
        <Picker id="branch-city" label={t('cityLabel')} required error={error('city')}>
          <CitySelect
            id="branch-city"
            country={form.country}
            province={provinceCode}
            value={form.city}
            cityId={form.cityId}
            // The city decides the branch's clock: its zone comes with it.
            onChange={(city, listed) =>
              onChange({
                city,
                cityId: listed?.id ?? null,
                ...(listed?.provinceCanonical && { province: listed.provinceCanonical }),
                ...(listed?.timeZone && { timeZone: listed.timeZone }),
              })
            }
            className={selectClass}
          />
        </Picker>
        <div className="sm:col-span-2">
          <Textarea
            id="branch-address"
            dir="auto"
            rows={2}
            required
            label={t('addressLabel')}
            value={form.address}
            error={error('address')}
            onChange={(e) => onChange({ address: e.target.value })}
          />
        </div>
        <Input
          id="branch-postal"
          dir="ltr"
          maxLength={20}
          label={t('postalCodeLabel')}
          value={form.postalCode}
          onChange={(e) => onChange({ postalCode: e.target.value })}
        />
        <Picker id="branch-timezone" label={t('timeZoneLabel')} hint={te('timeZoneHint')}>
          <TimeZoneSelect id="branch-timezone" value={form.timeZone} onChange={(timeZone) => onChange({ timeZone })} className={selectClass} />
        </Picker>
      </div>
    </div>
  )
}

function ServiceAreaFields({ form, onChange }: BranchFieldsProps) {
  return (
    <ServiceAreaEditor
      value={form.serviceArea}
      checkout={form.checkout}
      city={form.city}
      cityAreaId={form.cityAreaId}
      cityAreaCity={form.cityAreaCity}
      latitude={form.latitude}
      longitude={form.longitude}
      onChange={(serviceArea) => onChange({ serviceArea })}
    />
  )
}

function HoursFields({ form, onChange }: BranchFieldsProps) {
  return (
    <div id="branch-hours" tabIndex={-1} className="space-y-4 outline-none">
      <PresetPicker kind="working_hours" onApply={(preset) => onChange({ businessHours: preset.data.days })} />
      <WeekHoursFields hours={form.businessHours} onChange={(businessHours) => onChange({ businessHours })} />
    </div>
  )
}

function wholeNumber(text: string): number | undefined {
  return text === '' ? undefined : Math.max(0, parseInt(text, 10) || 0)
}

function enabledKeys(flags: Record<string, unknown>): string[] {
  return Object.keys(flags).filter((key) => key !== 'default' && flags[key] === true)
}

function OrderingFields({ form, onChange }: BranchFieldsProps) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit.ordering')
  const labels = useBranchLabels()
  const { orderTypes } = form.checkout
  const on = enabledKeys(orderTypes)

  const setOrderTypes = (change: Partial<BranchFormState['checkout']['orderTypes']>) =>
    onChange((f) => ({ checkout: { ...f.checkout, orderTypes: { ...f.checkout.orderTypes, ...change } } }))

  return (
    <div className="space-y-5">
      <ToggleCard
        label={te('enabled')}
        hint={te('enabledHint')}
        checked={form.checkout.orderingEnabled}
        onChange={(orderingEnabled) => onChange((f) => ({ checkout: { ...f.checkout, orderingEnabled } }))}
      />
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-medium text-[var(--fg)]">{te('types')}</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {Object.keys(orderTypes)
            .filter((key) => key !== 'default')
            .map((key) => (
              <ToggleCard
                key={key}
                label={labels.orderType(key)}
                checked={orderTypes[key] === true}
                onChange={(checked) =>
                  setOrderTypes({
                    [key]: checked,
                    // A type that is off cannot stay preselected.
                    ...(!checked && orderTypes.default === checkoutConfigKeyToWire(key) && { default: null }),
                  })
                }
              />
            ))}
        </div>
      </fieldset>
      {on.length > 1 && (
        <ChoiceRow
          legend={te('defaultType')}
          value={orderTypes.default ?? ''}
          options={[
            { value: '', label: te('noDefault') },
            ...on.map((key) => ({ value: checkoutConfigKeyToWire(key), label: labels.orderType(key) })),
          ]}
          onChange={(value) => setOrderTypes({ default: value || null })}
        />
      )}
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium text-[var(--fg)]">{te('unaccepted')}</legend>
        <p className="mb-3 mt-1 text-xs text-[var(--fg-muted)]">{te('unacceptedHint')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="branch-orderWarnMinutes"
            type="number"
            inputMode="numeric"
            dir="ltr"
            min={0}
            max={1440}
            placeholder="10"
            label={t('orderWarnMinutesLabel')}
            value={form.orderWarnMinutes ?? ''}
            onChange={(e) => onChange({ orderWarnMinutes: wholeNumber(e.target.value) })}
          />
          <Input
            id="branch-orderAutoCancelMinutes"
            type="number"
            inputMode="numeric"
            dir="ltr"
            min={0}
            max={1440}
            placeholder="30"
            label={t('orderAutoCancelMinutesLabel')}
            value={form.orderAutoCancelMinutes ?? ''}
            onChange={(e) => onChange({ orderAutoCancelMinutes: wholeNumber(e.target.value) })}
          />
        </div>
      </fieldset>
    </div>
  )
}

function PaymentFields({ form, onChange }: BranchFieldsProps) {
  const te = useTranslations('console.branchEdit')
  const labels = useBranchLabels()
  const { payments } = form.checkout
  // The server has no "cash on delivery" as a preselected method.
  const on = enabledKeys(payments).filter((key) => key !== 'cashOnDelivery')

  const setPayments = (change: Partial<BranchFormState['checkout']['payments']>) =>
    onChange((f) => ({ checkout: { ...f.checkout, payments: { ...f.checkout.payments, ...change } } }))

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.keys(payments)
          .filter((key) => key !== 'default')
          .map((key) => (
            <ToggleCard
              key={key}
              label={labels.payment(key)}
              checked={payments[key] === true}
              onChange={(checked) => setPayments({ [key]: checked, ...(!checked && payments.default === key && { default: null }) })}
            />
          ))}
      </div>
      {on.length > 1 && (
        <ChoiceRow
          legend={te('payments.defaultMethod')}
          value={payments.default ?? ''}
          options={[
            { value: '', label: te('ordering.noDefault') },
            ...on.map((key) => ({ value: checkoutConfigKeyToWire(key), label: labels.payment(key) })),
          ]}
          onChange={(value) => setPayments({ default: value || null })}
        />
      )}
    </div>
  )
}

function DeliveryFields({ form, onChange, currency }: BranchFieldsProps) {
  const te = useTranslations('console.branchEdit.delivery')
  const labels = useBranchLabels()
  const { delivery } = form.checkout

  const setDelivery = (change: Partial<BranchFormState['checkout']['delivery']>) =>
    onChange((f) => ({ checkout: { ...f.checkout, delivery: { ...f.checkout.delivery, ...change } } }))

  return (
    <div className="space-y-5">
      {!form.checkout.orderTypes.delivery && (
        <p className="rounded-xl bg-[var(--card-hover)] px-4 py-3 text-sm text-[var(--fg-muted)]">{te('off')}</p>
      )}
      {/* Where it delivers is the service area (the whole city unless edited), not a radius. */}
      <p className="text-sm text-[var(--fg-secondary)]">{te('areaIsServiceArea')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          id="branch-minimum-order"
          type="number"
          inputMode="decimal"
          dir="ltr"
          min={0}
          step="any"
          label={currency ? te('minimumIn', { currency: labels.currency(currency) }) : te('minimum')}
          value={delivery.minimumOrder ?? ''}
          onChange={(e) => setDelivery({ minimumOrder: e.target.value || null })}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {Object.keys(delivery)
          .filter((key) => typeof delivery[key] === 'boolean')
          .map((key) => (
            <ToggleCard
              key={key}
              label={labels.deliveryOption(key)}
              checked={delivery[key] === true}
              onChange={(checked) => setDelivery({ [key]: checked })}
            />
          ))}
      </div>
    </div>
  )
}

function ReservationFields({ form, onChange }: BranchFieldsProps) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit.reservations')
  return (
    <div className="space-y-5">
      <ToggleCard
        label={te('enabled')}
        hint={te('enabledHint')}
        checked={form.reservationsEnabled}
        onChange={(reservationsEnabled) => onChange({ reservationsEnabled })}
      />
      <div className="max-w-xs">
        <Input
          id="branch-max-capacity"
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={0}
          label={t('maxCapacityLabel')}
          hint={te('capacityHint')}
          value={form.maxCapacity ?? ''}
          onChange={(e) => onChange({ maxCapacity: wholeNumber(e.target.value) })}
        />
      </div>
    </div>
  )
}

function ImageFields({ form, onChange }: BranchFieldsProps) {
  const te = useTranslations('console.branchEdit.images')
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-5">
      <ImageUploader
        id="branch-image"
        variant="tile"
        tileClassName="h-40"
        label={te('logo')}
        hint={te('logoHint')}
        value={form.image}
        onChange={(image) => onChange({ image })}
        purpose="branch_logo"
      />
      <ImageUploader
        id="branch-cover-image"
        variant="tile"
        tileClassName="h-40"
        label={te('cover')}
        hint={te('coverHint')}
        value={form.coverImage}
        onChange={(coverImage) => onChange({ coverImage })}
        purpose="branch_cover"
      />
      <ImageUploader
        id="branch-hero-image"
        variant="tile"
        tileClassName="aspect-[5/2]"
        className="col-span-2"
        label={te('hero')}
        hint={te('heroHint')}
        value={form.heroImage}
        onChange={(heroImage) => onChange({ heroImage })}
        purpose="branch_hero"
      />
    </div>
  )
}

function FeatureFields({ form, onChange, businessTypes, businessCategories }: BranchFieldsProps) {
  const te = useTranslations('console.branchEdit.features')
  const inherited = useCategoryNames()(businessCategories).map((c) => c.name).join(te('separator'))
  // Amenities come from the superuser list for this business's types. Old
  // free-text values ("WiFi") count as their amenity; others stay pickable.
  const catalog = useAmenities(businessTypes)
  const amenities = [...new Set(form.amenities.map((v) => amenityKeyOf(catalog, v) ?? v))]
  const amenityOptions = mergeCatalogOptions(catalog.map((a) => a.key), amenities)
  const amenityName = (key: string) => catalog.find((a) => a.key === key)?.name ?? key
  return (
    <div className="space-y-5">
      <CategoryPicker
        types={businessTypes ?? []}
        value={form.categoryIds}
        onChange={(categoryIds) => onChange({ categoryIds })}
        hint={inherited ? te('categoriesInherited', { names: inherited }) : te('categoriesHint')}
      />
      <FeatureChips
        legend={te('amenities')}
        options={amenityOptions}
        value={amenities}
        onChange={(next) => onChange({ amenities: next })}
        label={amenityName}
      />
    </div>
  )
}

function FeatureChips({ legend, options, value, onChange, label }: {
  legend: string
  options: string[]
  value: string[]
  onChange: (value: string[]) => void
  label?: (option: string) => string
}) {
  const labels = useBranchLabels()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium text-[var(--fg)]">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = value.includes(option)
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== option) : [...value, option])}
              className={cn(
                'inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                on
                  ? 'border-[var(--accent-border)] bg-[var(--accent-subtle)] font-medium text-[var(--accent-text)]'
                  : 'border-[var(--border)] text-[var(--fg-secondary)] hover:bg-[var(--card-hover)]',
              )}
            >
              {on && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
              {label ? label(option) : labels.feature(option)}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
