'use client'

/** One section of the branch page: shown as a summary, edited in place. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Check, ImageOff, Minus, Pencil } from 'lucide-react'
import { SettingsCard } from '@/components/admin/tenant-settings-controls'
import { MapViewLazy } from '@/components/maps'
import { Badge, EmailLink, Ltr, PhoneLink } from '@/components/ui'
import { Button } from '@/components/ui/Button'
import { useMoney } from '@/hooks/use-money'
import { useBranchEdit } from '@/hooks/use-branch-edit'
import { useTenantVertical } from '@/hooks/verticals'
import { useDateTime } from '@/i18n/hooks'
import { savedHours, weekFor } from '@/lib/branch-hours-form'
import { wireToCheckoutConfigKey } from '@/lib/checkout-options'
import { parseMapCoordinates } from '@/lib/coordinates'
import { resolveBranchServiceArea } from '@/lib/geo'
import { readMapsSettings } from '@/lib/maps/config'
import { cn } from '@/utils'
import type { Branch } from '@/types/branch'
import type { BranchField, BranchSection } from '@/types/branch-form'
import { useCityAreas } from '@/hooks/city-areas'
import { BranchSectionFields } from './BranchFormFields'
import { useBranchLabels } from './branch-labels'
import { CategoryTags } from '@/components/business/CategoryTags'
import type { ChosenCategory } from '@/services/business-types.service'
import { useAmenityName } from '@/hooks/useAmenities'

export function BranchSectionCard({ section, branch, canEdit, businessTypes, businessCategories, wide }: {
  section: BranchSection
  branch: Branch
  canEdit: boolean
  /** The business's types: the categories and amenities offered when editing. */
  businessTypes?: string[]
  businessCategories?: ChosenCategory[]
  /** Full width in the two-column layout even while only shown. */
  wide?: boolean
}) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit')
  const [editing, setEditing] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)

  // Opening moves the focus into the section, closing gives it back to the button.
  useEffect(() => {
    if (editing) wrapRef.current?.focus()
    else if (wasEditing.current) editButtonRef.current?.focus()
    wasEditing.current = editing
  }, [editing])

  const title = te(`${section}.title`)
  return (
    <div
      ref={wrapRef}
      tabIndex={-1}
      data-testid={`branch-section-${section}`}
      className={cn('min-w-0 rounded-2xl outline-none [&>*]:h-full', (wide || editing) && 'lg:col-span-2', editing && 'ring-2 ring-[var(--accent-border)]')}
    >
      <SettingsCard
        title={title}
        hint={editing ? te(`${section}.hint`) : undefined}
        action={
          canEdit && !editing ? (
            <Button
              ref={editButtonRef}
              type="button"
              variant="secondary"
              size="sm"
              aria-label={te('editSection', { section: title })}
              onClick={() => setEditing(true)}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              {t('edit')}
            </Button>
          ) : undefined
        }
      >
        {editing ? (
          <SectionEditor section={section} branch={branch} businessTypes={businessTypes} businessCategories={businessCategories} onClose={() => setEditing(false)} />
        ) : (
          <SectionSummary section={section} branch={branch} />
        )}
      </SettingsCard>
    </div>
  )
}

function SectionEditor({ section, branch, businessTypes, businessCategories, onClose }: {
  section: BranchSection
  branch: Branch
  businessTypes?: string[]
  businessCategories?: ChosenCategory[]
  onClose: () => void
}) {
  const t = useTranslations('console')
  const [focusField, setFocusField] = useState<BranchField | null>(null)
  useEffect(() => {
    if (!focusField) return
    document.getElementById(`branch-${focusField}`)?.focus()
    setFocusField(null)
  }, [focusField])
  const edit = useBranchEdit(branch, { onSaved: onClose, onInvalid: setFocusField })

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (edit.dirty) void edit.save()
        else onClose()
      }}
    >
      <BranchSectionFields
        section={section}
        form={edit.form}
        onChange={edit.change}
        errors={edit.errors}
        businessTypes={businessTypes}
        businessCategories={businessCategories}
        currency={branch.currency}
      />
      <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-[var(--border)] pt-4">
        <Button type="button" variant="ghost" disabled={edit.saving} onClick={onClose}>{t('cancel')}</Button>
        <Button type="submit" loading={edit.saving} disabled={!edit.dirty}>{t('saveChanges')}</Button>
      </div>
    </form>
  )
}

// ── Summaries ────────────────────────────────────────────────────────────────

function Rows({ rows }: { rows: [label: string, value: ReactNode][] }) {
  const t = useTranslations('console')
  return (
    <dl className="divide-y divide-[var(--border)] text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
          <dt className="text-[var(--fg-muted)]">{label}</dt>
          <dd className="min-w-0 break-words font-medium text-[var(--fg)]">
            {value === null || value === undefined || value === '' ? (
              <span className="font-normal text-[var(--fg-muted)]">{t('notSetLabel')}</span>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** What is on, and, quieter, what is off. */
function Flags({ items }: { items: [label: string, on: boolean][] }) {
  const te = useTranslations('console.branchEdit')
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map(([label, on]) => (
        <li
          key={label}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm',
            on ? 'bg-[var(--success-subtle)] text-[var(--success-text)]' : 'bg-[var(--card-hover)] text-[var(--fg-muted)]',
          )}
        >
          {on ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Minus className="h-3.5 w-3.5" aria-hidden="true" />}
          {label}
          <span className="sr-only">: {on ? te('on') : te('off')}</span>
        </li>
      ))}
    </ul>
  )
}

function flagKeys(flags: Record<string, unknown>): string[] {
  return Object.keys(flags).filter((key) => typeof flags[key] === 'boolean')
}

function SectionSummary({ section, branch }: { section: BranchSection; branch: Branch }) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit')
  const labels = useBranchLabels()
  const amenityName = useAmenityName()
  const money = useMoney()
  const { checkout, location, contact } = branch
  const onOff = (on: boolean) => (on ? te('on') : te('off'))
  const minutes = (value: number | undefined) =>
    value === undefined || value === null ? null : value === 0 ? te('off') : te('minutes', { count: value })

  switch (section) {
    case 'basics':
      return (
        <div className="space-y-4">
          {branch.description && <p dir="auto" className="text-sm leading-relaxed text-[var(--fg-secondary)]">{branch.description}</p>}
          <Rows
            rows={[
              [te('basics.type'), te(`basics.${branch.type}`)],
              [te('basics.language'), branch.language && labels.language(branch.language)],
              [t('currencyLabel'), branch.currency && labels.currency(branch.currency)],
              [te('basics.visible'), onOff(branch.marketplaceVisible !== false)],
            ]}
          />
        </div>
      )
    case 'contact':
      return (
        <Rows
          rows={[
            [t('phoneLabel'), contact.phone_number && <PhoneLink value={contact.phone_number} icon={false} />],
            [t('emailLabel'), contact.email && <EmailLink value={contact.email} icon={false} />],
            [
              t('websiteLabel'),
              contact.website && (
                <a href={contact.website} target="_blank" rel="noreferrer" className="text-[var(--accent-text)] hover:underline">
                  <Ltr>{contact.website}</Ltr>
                </a>
              ),
            ],
          ]}
        />
      )
    case 'location':
      return (
        <div className="grid gap-5 lg:grid-cols-2">
          <Rows
            rows={[
              [t('addressLabel'), location.address && <bdi>{location.address}</bdi>],
              [t('cityLabel'), location.city && labels.city(location.country, location.city)],
              [t('countryLabel'), location.country && labels.country(location.country)],
              [t('postalCodeLabel'), location.postalCode && <Ltr>{location.postalCode}</Ltr>],
              [t('timeZoneLabel'), branch.timeZone && branch.timeZone !== 'UTC' && <Ltr>{branch.timeZone}</Ltr>],
            ]}
          />
          <PinMap branch={branch} />
        </div>
      )
    case 'serviceArea':
      return <ServiceAreaSummary branch={branch} />
    case 'hours':
      return <HoursSummary branch={branch} />
    case 'ordering':
      return (
        <div className="space-y-4">
          <Flags
            items={[
              [te('ordering.enabled'), checkout.orderingEnabled],
              ...flagKeys(checkout.orderTypes).map((key): [string, boolean] => [labels.orderType(key), checkout.orderTypes[key] === true]),
            ]}
          />
          <Rows
            rows={[
              [te('ordering.defaultType'), checkout.orderTypes.default && labels.orderType(wireToCheckoutConfigKey(checkout.orderTypes.default))],
              [t('orderWarnMinutesLabel'), minutes(branch.orderWarnMinutes)],
              [t('orderAutoCancelMinutesLabel'), minutes(branch.orderAutoCancelMinutes)],
            ]}
          />
        </div>
      )
    case 'payments':
      return (
        <div className="space-y-4">
          <Flags items={flagKeys(checkout.payments).map((key) => [labels.payment(key), checkout.payments[key] === true])} />
          <Rows rows={[[te('payments.defaultMethod'), checkout.payments.default && labels.payment(wireToCheckoutConfigKey(checkout.payments.default))]]} />
        </div>
      )
    case 'delivery':
      return (
        <div className="space-y-4">
          <Flags items={flagKeys(checkout.delivery).map((key) => [labels.deliveryOption(key), checkout.delivery[key] === true])} />
          <Rows
            rows={[
              [te('delivery.minimum'), checkout.delivery.minimumOrder && money.formatIn(checkout.delivery.minimumOrder, branch.currency)],
            ]}
          />
        </div>
      )
    case 'reservations':
      return (
        <Rows
          rows={[
            [te('reservations.enabled'), onOff(branch.reservationsEnabled)],
            [t('maxCapacityLabel'), branch.maxCapacity],
          ]}
        />
      )
    case 'images':
      return (
        <div className="grid grid-cols-3 gap-3">
          <Picture label={te('images.logo')} src={branch.image} />
          <Picture label={te('images.cover')} src={branch.coverImage} />
          <Picture label={te('images.hero')} src={branch.heroImage} />
        </div>
      )
    case 'features':
      return (
        <div className="space-y-4">
          <CategoryTags categories={branch.categories} titleClassName="text-sm text-[var(--fg-muted)]" />
          {!branch.categories?.length && <Tags label={te('features.categories')} values={[]} />}
          <Tags label={te('features.amenities')} values={branch.amenities ?? []} name={amenityName} />
        </div>
      )
  }
}

function PinMap({ branch }: { branch: Branch }) {
  const t = useTranslations('console')
  const te = useTranslations('console.branchEdit')
  const vertical = useTenantVertical()
  const { latitude, longitude } = branch.location
  const pin = useMemo(() => parseMapCoordinates(latitude, longitude), [latitude, longitude])
  if (!pin) {
    return (
      <p className="grid min-h-40 place-items-center rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-center text-sm text-[var(--fg-muted)]">
        {te('location.noPin')}
      </p>
    )
  }
  return (
    <div className="space-y-2">
      <MapViewLazy
        center={pin}
        zoom={15}
        markers={[{ id: 'branch', position: pin, emoji: vertical.emoji }]}
        scrollWheelZoom={false}
        ariaLabel={te('location.mapAria')}
        className="h-56 w-full overflow-hidden rounded-xl border border-[var(--border)]"
      />
      <p className={cn('text-xs', branch.locationVerifiedAt ? 'text-[var(--success-text)]' : 'text-[var(--warning-text)]')}>
        {t(branch.locationVerifiedAt ? 'serviceArea.pinVerified' : 'serviceArea.pinUnverified')}
      </p>
    </div>
  )
}

function ServiceAreaSummary({ branch }: { branch: Branch }) {
  const t = useTranslations('console')
  const vertical = useTenantVertical()
  const maxRadiusKm = useMemo(() => readMapsSettings().maxServiceRadiusKm, [])
  const borders = useCityAreas([branch.cityAreaId])
  const cityArea = branch.cityAreaId ? borders.data?.get(branch.cityAreaId) ?? null : null
  const area = resolveBranchServiceArea({ ...branch, cityArea, city: branch.location.city }, vertical, { maxRadiusKm })
  const shape = area.shape
  const mode = t(`serviceArea.modes.${area.mode}`)
  const own = branch.serviceArea?.shape
  const where =
    shape.type === 'city'
      ? t('serviceArea.summaryCity', { mode, city: shape.name ?? branch.location.city, added: shape.add?.length ?? 0, removed: shape.remove?.length ?? 0 })
      : own?.type === 'circle' || own?.type === 'polygon' || !branch.location.city
        ? shape.type === 'circle'
          ? t('serviceArea.summaryCircle', { mode, radius: shape.radiusKm })
          : t('serviceArea.summaryDrawn', { mode })
        : t('serviceArea.summaryWaiting', { mode, city: branch.location.city, radius: shape.type === 'circle' ? shape.radiusKm : 0 })
  return (
    <Rows
      rows={[
        [t('serviceArea.mode'), mode],
        [t('branchEdit.serviceArea.source'), where],
      ]}
    />
  )
}

function HoursSummary({ branch }: { branch: Branch }) {
  const t = useTranslations('console')
  const tDay = useTranslations('presets.days')
  const dt = useDateTime()
  const week = weekFor(useLocale())
  const hours = savedHours(branch)
  if (hours.length === 0) return <p className="text-sm text-[var(--fg-muted)]">{t('businessEdit.hours.notSetHint')}</p>
  return (
    <Rows
      rows={week.map((day) => {
        const h = hours.find((entry) => entry.day === day)
        return [
          tDay(day),
          !h || h.isClosed ? (
            <span className="font-normal text-[var(--fg-muted)]">{t('closedLabel')}</span>
          ) : (
            `${dt.clock(h.open)} ${t('businessEdit.hours.to')} ${dt.clock(h.close)}`
          ),
        ]
      })}
    />
  )
}

function Picture({ label, src }: { label: string; src?: string }) {
  return (
    <figure className="min-w-0">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="h-24 w-full rounded-xl border border-[var(--border)] object-cover" />
      ) : (
        <div className="grid h-24 w-full place-items-center rounded-xl border border-dashed border-[var(--border-strong)] text-[var(--fg-muted)]">
          <ImageOff className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <figcaption className="mt-1.5 text-xs text-[var(--fg-muted)]">{label}</figcaption>
    </figure>
  )
}

function Tags({ label, values, name }: { label: string; values: string[]; name?: (value: string) => string }) {
  const t = useTranslations('console')
  const labels = useBranchLabels()
  return (
    <div>
      <p className="mb-2 text-sm text-[var(--fg-muted)]">{label}</p>
      {values.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {values.map((value) => <Badge key={value} variant="secondary" className="text-sm text-[var(--fg)]">{name ? name(value) : labels.feature(value)}</Badge>)}
        </div>
      ) : (
        <p className="text-sm text-[var(--fg-muted)]">{t('notSetLabel')}</p>
      )}
    </div>
  )
}
