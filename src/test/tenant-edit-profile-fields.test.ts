import { describe, it, expect } from 'vitest'
import {
  galleryUrlsFromImageFields,
  socialHref,
  socialRest,
  websiteRest,
} from '@/lib/prefixed-input'
import { EMPTY_IMAGE_FIELD, type ImageFieldValue } from '@/components/ImageUploader'
import { formFromTenant, formToSettingsPatch, formsEqual, savedGalleryValue, validateTenantForm } from '@/lib/tenant-settings-form'
import { sanitizeTenantSettingsPatch } from '@/lib/tenant-settings'
import { latinText, toInternational } from '@/lib/latin-input'
import { fullAddress } from '@/lib/full-address'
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

  it('what Discover works out itself is never sent', () => {
    const marketplace = patchOf({ tagline: 'x' }).marketplace
    for (const key of ['tags', 'priceLevel', 'featured', 'popular', 'isNew']) expect(marketplace).not.toHaveProperty(key)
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

  it('an email takes Latin only', () => {
    expect(latinText('infoسلام@ glow.example۱۲')).toBe('info@glow.example12')
  })

  it('a phone saved without a country code gets the one of the business', () => {
    expect(toInternational('021 555', 'IR', '+98')).toBe('+9821555')
    expect(toInternational('۰۹۱۲۳۴۵۶۷۸۹', 'IR', '+98')).toBe('+989123456789')
    expect(toInternational('989123456789', 'IR', '+98')).toBe('+989123456789')
    expect(toInternational('0090 532 1234567', 'IR', '+98')).toBe('+905321234567')
    expect(toInternational('+971 50 123', 'IR', '+98')).toBe('+97150123')
    expect(toInternational('06 123456', 'IT', '+39')).toBe('+3906123456')
    expect(toInternational('', 'IR', '+98')).toBe('')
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

describe('Edit business — fixed "www." and "@"', () => {
  it('the form holds only what comes after them', () => {
    expect(websiteRest(undefined)).toBe('')
    expect(websiteRest('www.example.com')).toBe('example.com')
    expect(websiteRest('https://www.example.com/menu')).toBe('example.com/menu')
    expect(websiteRest('سلامexample.com')).toBe('example.com')
    expect(socialRest('@@glow')).toBe('glow')
    expect(socialRest('https://www.instagram.com/glow/?hl=fa')).toBe('glow')
    expect(socialRest('x.com/glow')).toBe('glow')
    expect(socialRest('https://youtube.com/@glow')).toBe('glow')
  })

  it('joins them again for saving; an empty one is left out', () => {
    expect((patchOf({ website: 'example.com' }).marketplace as Marketplace).website).toBe('www.example.com')
    const social = { ...formFromTenant(TENANT).social, instagram: '', youtube: 'new' }
    const links = (patchOf({ social }).marketplace as Marketplace).socialLinks
    expect(links?.instagram).toBeUndefined()
    expect(links?.youtube).toBe('@new')
  })

  it('a link saved in another form is kept until it is edited', () => {
    const tenant = {
      ...TENANT,
      settings: { marketplace: { website: 'https://glow.example', socialLinks: { facebook: 'https://facebook.com/glow' } } },
    } as unknown as Tenant
    const initial = formFromTenant(tenant)
    expect(initial.website).toBe('glow.example')
    const sent = formToSettingsPatch({ ...initial, tagline: 'x' }, initial, tenant, []).marketplace as Marketplace
    expect(sent.website).toBe('https://glow.example')
    expect(sent.socialLinks?.facebook).toBe('https://facebook.com/glow')
  })

  it('a saved name opens the real profile', () => {
    expect(socialHref('instagram', '@glow')).toBe('https://instagram.com/glow')
    expect(socialHref('twitter', '@glow')).toBe('https://x.com/glow')
    expect(socialHref('youtube', '@glow')).toBe('https://youtube.com/@glow')
    expect(socialHref('youtube', '@channel/UC1')).toBe('https://youtube.com/channel/UC1')
    expect(socialHref('facebook', 'https://facebook.com/glow')).toBe('https://facebook.com/glow')
    expect(socialHref('facebook', '@')).toBeNull()
  })
})

describe('Public page — address', () => {
  it('street and city, the city once', () => {
    expect(fullAddress('خیابان ولیعصر', 'تهران')).toBe('خیابان ولیعصر، تهران')
    expect(fullAddress('1 Main St, Dubai', 'Dubai')).toBe('1 Main St, Dubai')
    expect(fullAddress('1 Main St', 'Dubai')).toBe('1 Main St, Dubai')
    expect(fullAddress(undefined, 'Dubai')).toBe('Dubai')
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
