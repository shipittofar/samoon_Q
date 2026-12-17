/**
 * Form state of the console's business edit page: read from a Tenant, compared
 * for unsaved changes, checked, and turned back into a settings patch.
 *
 * The backend merges a settings patch at the top level only: a key left out
 * stays as it was, and `marketplace` / `featureFlags` are replaced whole. So clearing
 * a contact means sending '' and clearing a listing field means leaving it out
 * of the new `marketplace`. Tags, price level, featured, popular and new are
 * worked out by the server and never sent.
 */
import { EMPTY_IMAGE_FIELD, type ImageFieldValue } from '@/components/ImageUploader'
import { persistableMediaUrl } from '@/lib/image-asset-write'
import { SOCIAL_PREFIX, WEBSITE_PREFIX, joinPrefix, socialRest, websiteRest, type SocialNetwork } from '@/lib/prefixed-input'
import { featureFlagsPatch, modulesFromTenant, type BusinessModuleState } from '@/lib/business-modules'
import { SYSTEM_LISTING_KEYS, getMarketplaceMeta, gallerySrcList, pickTenantMarketplace } from '@/types/marketplace'
import type { TenantMarketplaceSettings } from '@/types/marketplace'
import type { AddressCapabilities } from '@/types/address'
import type { Tenant } from '@/types'

export const ADDRESS_CAPABILITY_KEYS: (keyof AddressCapabilities)[] = [
  'cash_on_delivery',
  'scheduled_delivery',
  'same_day',
  'contactless_delivery',
]

export type SocialKey = SocialNetwork
export type ImageKey = 'logo' | 'card' | 'cover' | 'hero'
type SavedGalleryItem = NonNullable<TenantMarketplaceSettings['gallery']>[number]

export interface GalleryItem {
  id: string
  field: ImageFieldValue
  /** What the server holds for this picture; sent back untouched. */
  saved?: SavedGalleryItem
}

export interface TenantSettingsFormState {
  description: string
  contactEmail: string
  contactPhone: string
  capabilities: AddressCapabilities
  images: Record<ImageKey, ImageFieldValue>
  tagline: string
  story: string
  /** After the fixed "www.". */
  website: string
  /** After the fixed "@". */
  social: Record<SocialKey, string>
  gallery: GalleryItem[]
  modules: BusinessModuleState
}

export type TenantSettingsFormError = 'email'

function imageField(url?: string | null): ImageFieldValue {
  return { ...EMPTY_IMAGE_FIELD, existingUrl: url ?? '' }
}

export function formFromTenant(tenant: Tenant): TenantSettingsFormState {
  const settings = tenant.settings
  const meta = getMarketplaceMeta(settings)
  const caps = settings?.addressCapabilities
  return {
    description: tenant.description ?? '',
    contactEmail: settings?.contactEmail ?? '',
    contactPhone: settings?.contactPhone ?? '',
    capabilities: {
      cash_on_delivery: caps?.cash_on_delivery === true,
      scheduled_delivery: caps?.scheduled_delivery === true,
      same_day: caps?.same_day === true,
      contactless_delivery: caps?.contactless_delivery === true,
    },
    images: {
      logo: imageField(tenant.image),
      card: imageField(tenant.discoverAvatar),
      cover: imageField(tenant.discoverCover),
      hero: imageField(tenant.heroImage),
    },
    tagline: meta?.tagline ?? '',
    story: meta?.story ?? '',
    website: websiteRest(meta?.website),
    social: {
      instagram: socialRest(meta?.socialLinks?.instagram),
      twitter: socialRest(meta?.socialLinks?.twitter),
      facebook: socialRest(meta?.socialLinks?.facebook),
      youtube: socialRest(meta?.socialLinks?.youtube),
    },
    gallery: (meta?.gallery ?? []).map((saved, index) => ({
      id: `saved-${index}`,
      field: imageField(gallerySrcList([saved])[0]),
      saved,
    })),
    modules: modulesFromTenant(tenant),
  }
}

function imageSignature(field: ImageFieldValue): string {
  if (field.file) return `file:${field.file.name}:${field.file.size}:${field.file.lastModified}`
  return field.cleared ? '' : field.existingUrl
}

function signature(form: TenantSettingsFormState): string {
  return JSON.stringify({
    ...form,
    description: form.description.trim(),
    images: Object.values(form.images).map(imageSignature),
    gallery: form.gallery.map((item) => `${item.saved ? item.id : 'new'}:${imageSignature(item.field)}`),
  })
}

export function formsEqual(a: TenantSettingsFormState, b: TenantSettingsFormState): boolean {
  return a === b || signature(a) === signature(b)
}

/**
 * Checks only what was changed here, so an odd value saved long ago never
 * blocks an unrelated edit.
 */
export function validateTenantForm(
  form: TenantSettingsFormState,
  initial: TenantSettingsFormState,
): TenantSettingsFormError[] {
  const errors: TenantSettingsFormError[] = []
  const email = form.contactEmail.trim()
  if (email && email !== initial.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('email')
  return errors
}

/** Gallery value for an untouched picture: keeps its asset id. */
export function savedGalleryValue(item: GalleryItem): SavedGalleryItem | null {
  if (!item.saved || item.field.cleared) return null
  if (typeof item.saved === 'string') return persistableMediaUrl(item.saved) ?? null
  const src = persistableMediaUrl(item.saved.src)
  if (!item.saved.asset_id) return src ?? null
  return src ? { asset_id: item.saved.asset_id, src } : { asset_id: item.saved.asset_id }
}

export function formToSettingsPatch(
  form: TenantSettingsFormState,
  initial: TenantSettingsFormState,
  tenant: Tenant,
  gallery: SavedGalleryItem[],
): Record<string, unknown> {
  const featureFlags = featureFlagsPatch(tenant, initial.modules, form.modules)
  const listing = { ...getMarketplaceMeta(tenant.settings) }
  for (const key of SYSTEM_LISTING_KEYS) delete listing[key]
  // A link nobody touched goes back exactly as it was saved.
  const social = (key: SocialKey) =>
    form.social[key] === initial.social[key] ? listing.socialLinks?.[key] : joinPrefix(SOCIAL_PREFIX, form.social[key])
  return {
    description: form.description.trim(),
    contactEmail: form.contactEmail.trim(),
    contactPhone: form.contactPhone.trim(),
    addressCapabilities: form.capabilities,
    ...(featureFlags ? { featureFlags } : {}),
    marketplace: pickTenantMarketplace({
      ...listing,
      tagline: form.tagline.trim() || undefined,
      story: form.story.trim() || undefined,
      website: form.website === initial.website ? listing.website : joinPrefix(WEBSITE_PREFIX, form.website),
      gallery,
      socialLinks: {
        instagram: social('instagram'),
        twitter: social('twitter'),
        facebook: social('facebook'),
        youtube: social('youtube'),
      },
    }),
  }
}
