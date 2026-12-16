import { describe, it, expect } from 'vitest'
import {
  SOCIAL_PREFIX,
  WEBSITE_PREFIX,
  applyPrefixInput,
  galleryUrlsFromImageFields,
  initPrefixedField,
  valueForPrefixedSave,
} from '@/lib/prefixed-input'
import { EMPTY_IMAGE_FIELD, type ImageFieldValue } from '@/components/ImageUploader'
import { formFromTenant, formToSettingsPatch, formsEqual, savedGalleryValue, validateTenantForm } from '@/lib/tenant-settings-form'
import { sanitizeTenantSettingsPatch } from '@/lib/tenant-settings'
import { splitTags } from '@/components/admin/tenant-settings-controls'
import fa from '@/i18n/locales/fa.json'
import type { Tenant } from '@/types'

const TENANT = {
  id: 't1',
  name: 'Glow',
  slug: 'glow',
  status: 'ACTIVE',
  description: 'Old text',
  settings: {
    contactEmail: 'old@glow.example',
    contactPhone: '021555',
    marketplace: {
      tags: ['Hair'],
      priceLevel: 2,
      gallery: [{ asset_id: 'a1', src: 'https://cdn.example/a.jpg' }],
      socialLinks: { instagram: '@glow' },
    },
  },
} as unknown as Tenant

type Marketplace = { tags?: string[]; priceLevel?: number; socialLinks?: Record<string, string>; website?: string; description?: string }

function patchOf(change: Partial<ReturnType<typeof formFromTenant>>) {
  const initial = formFromTenant(TENANT)
  return formToSettingsPatch({ ...initial, ...change }, initial, TENANT, [])
}

describe('Edit business — unsaved changes', () => {
  it('an untouched form equals the saved one, and an undone edit does too', () => {
    const initial = formFromTenant(TENANT)
    expect(formsEqual(formFromTenant(TENANT), initial)).toBe(true)
    expect(formsEqual({ ...initial, tagline: 'x' }, initial)).toBe(false)
    expect(formsEqual({ ...initial, tagline: '' }, initial)).toBe(true)
  })

  it('sees a new picture as a change', () => {
    const initial = formFromTenant(TENANT)
    const logo = { ...EMPTY_IMAGE_FIELD, file: new File(['x'], 'l.png') }
    expect(formsEqual({ ...initial, images: { ...initial.images, logo } }, initial)).toBe(false)
  })
})

describe('Edit business — what is sent', () => {
  it('an emptied contact reaches the server as an empty string', () => {
    const sent = sanitizeTenantSettingsPatch(patchOf({ contactPhone: '', contactEmail: ' ' }))
    expect(sent.contactPhone).toBe('')
    expect(sent.contactEmail).toBe('')
  })

  it('cleared tags and price level are not brought back', () => {
    const marketplace = patchOf({ tags: [], priceLevel: null }).marketplace as Marketplace
    expect(marketplace.tags).toEqual([])
    expect(marketplace.priceLevel).toBeUndefined()
  })

  it('brand color, fonts and the old notification table are never written', () => {
    const sent = patchOf({ tagline: 'x' })
    expect(sent).not.toHaveProperty('theme')
    expect(sent).not.toHaveProperty('notificationMatrix')
    expect(sent).not.toHaveProperty('featureFlags')
  })

  it('switching a section sends the feature flags', () => {
    const modules = { ...formFromTenant(TENANT).modules, reviews: false }
    expect(patchOf({ modules }).featureFlags).toEqual({ 'reviews.enabled': false })
  })

  it('a saved gallery picture keeps its asset id', () => {
    expect(savedGalleryValue(formFromTenant(TENANT).gallery[0])).toEqual({ asset_id: 'a1', src: 'https://cdn.example/a.jpg' })
  })
})

describe('Edit business — checks', () => {
  it('refuses a wrong email, only when it was changed', () => {
    const initial = formFromTenant(TENANT)
    expect(validateTenantForm({ ...initial, contactEmail: 'x' }, initial)).toEqual(['email'])
    const odd = { ...initial, contactEmail: 'x' }
    expect(validateTenantForm({ ...odd, tagline: 'y' }, odd)).toEqual([])
  })

  it('splits tags on Persian commas too', () => {
    expect(splitTags('قهوه، کیک, چای')).toEqual(['قهوه', 'کیک', 'چای'])
  })
})

describe('Persian wording', () => {
  it('calls a business کسب‌وکار, never تنانت or مستأجر', () => {
    expect(JSON.stringify(fa)).not.toMatch(/تنانت|مستأجر|مستاجر/)
  })
})

describe('Edit Tenant — description', () => {
  it('loads and saves Tenant.description (not a duplicate field)', () => {
    expect(formFromTenant(TENANT).description).toBe('Old text')
    const patch = patchOf({ description: ' New ' })
    expect(patch.description).toBe('New')
    expect((patch.marketplace as Marketplace).description).toBeUndefined()
  })
})

describe('Edit Tenant — website prefix', () => {
  it('empty website starts with www. without stacking', () => {
    expect(initPrefixedField('', WEBSITE_PREFIX)).toBe('www.')
    expect(initPrefixedField('www.example.com', WEBSITE_PREFIX)).toBe('www.example.com')
    expect(initPrefixedField('https://samoon.com', WEBSITE_PREFIX)).toBe('https://samoon.com')
    expect(applyPrefixInput('', WEBSITE_PREFIX)).toBe('www.')
    expect(applyPrefixInput('www.www.example.com', WEBSITE_PREFIX)).toBe('www.example.com')
    expect(applyPrefixInput('www.example.com', WEBSITE_PREFIX)).toBe('www.example.com')
    expect(valueForPrefixedSave('www.', WEBSITE_PREFIX)).toBeUndefined()
    expect((patchOf({ website: 'www.' }).marketplace as Marketplace).website).toBeUndefined()
  })
})

describe('Edit Tenant — social @ prefix', () => {
  const fields = ['instagram', 'twitter', 'facebook', 'youtube'] as const

  it.each(fields)('empty %s starts with @ and does not duplicate', (field) => {
    expect(initPrefixedField('', SOCIAL_PREFIX)).toBe('@')
    expect(initPrefixedField('@username', SOCIAL_PREFIX)).toBe('@username')
    expect(applyPrefixInput('', SOCIAL_PREFIX)).toBe('@')
    expect(applyPrefixInput('@@username', SOCIAL_PREFIX)).toBe('@username')
    expect(applyPrefixInput('@username', SOCIAL_PREFIX)).toBe('@username')
    expect(valueForPrefixedSave('@', SOCIAL_PREFIX)).toBeUndefined()
    const social = { ...formFromTenant(TENANT).social, [field]: '@new' }
    expect((patchOf({ social }).marketplace as Marketplace).socialLinks?.[field]).toBe('@new')
  })
})

describe('Edit Tenant — gallery ImageUploader', () => {
  it('keeps existing URLs when adding another slot and drops cleared images', () => {
    const existing: ImageFieldValue = { ...EMPTY_IMAGE_FIELD, existingUrl: 'https://cdn.example/a.jpg' }
    const emptyNew: ImageFieldValue = { ...EMPTY_IMAGE_FIELD }
    const added = [existing, emptyNew]
    expect(galleryUrlsFromImageFields(added, () => 'https://cdn.example/new.jpg')).toEqual(['https://cdn.example/a.jpg'])

    const withFile: ImageFieldValue = { file: new File(['x'], 'b.png', { type: 'image/png' }), existingUrl: '', cleared: false }
    expect(
      galleryUrlsFromImageFields([existing, withFile], (file) => `mock://${file.name}`),
    ).toEqual(['https://cdn.example/a.jpg', 'mock://b.png'])

    const removed: ImageFieldValue = { ...existing, cleared: true }
    expect(galleryUrlsFromImageFields([removed, withFile], (file) => `mock://${file.name}`)).toEqual(['mock://b.png'])
  })
})
