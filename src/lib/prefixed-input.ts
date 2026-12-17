/**
 * Website and social links of a business. The first part ("www.", "@") is
 * fixed on screen; the form holds only what comes after it, and the two are
 * joined again for saving.
 */
import { latinText } from '@/lib/latin-input'

export const WEBSITE_PREFIX = 'www.'
export const SOCIAL_PREFIX = '@'

/** What comes after "www.": a pasted or saved full address loses its start. */
export function websiteRest(text: string | null | undefined): string {
  return latinText(text ?? '')
    .replace(/^[a-z][a-z\d+.-]*:\/\//i, '')
    .replace(/^(www\.)+/i, '')
}

const SOCIAL_HOST = /^(?:[a-z][a-z\d+.-]*:\/\/)?(?:[a-z\d-]+\.)*(?:instagram|twitter|x|facebook|fb|youtube)\.com\//i

/** What comes after "@": also taken out of a pasted or saved profile link. */
export function socialRest(text: string | null | undefined): string {
  const latin = latinText(text ?? '')
  const path = latin.replace(SOCIAL_HOST, '')
  const name = path === latin ? latin : path.replace(/[?#](?!id=).*$/, '').replace(/\/+$/, '')
  return name.replace(/^@+/, '')
}

/** Value to save: the prefix and what was typed, or nothing when empty. */
export function joinPrefix(prefix: string, rest: string): string | undefined {
  const value = rest.trim()
  return value ? `${prefix}${value}` : undefined
}

export type SocialNetwork = 'instagram' | 'twitter' | 'facebook' | 'youtube'

const SOCIAL_BASE: Record<SocialNetwork, string> = {
  instagram: 'https://instagram.com/',
  twitter: 'https://x.com/',
  facebook: 'https://facebook.com/',
  youtube: 'https://youtube.com/',
}

/** Address of a profile saved as "@name" (or as a full link). */
export function socialHref(network: SocialNetwork, value: string | null | undefined): string | null {
  const text = value?.trim()
  if (!text) return null
  if (/^https?:\/\//i.test(text)) return text
  const name = socialRest(text)
  if (!name) return null
  // YouTube keeps the "@" in the address of a name, not of "channel/…".
  return `${SOCIAL_BASE[network]}${network === 'youtube' && !name.includes('/') ? '@' : ''}${name}`
}

export function galleryUrlsFromImageFields(
  fields: Array<{ file: File | null; existingUrl: string; cleared: boolean }>,
  fileToUrl: (file: File) => string,
): string[] {
  const urls: string[] = []
  for (const field of fields) {
    if (field.cleared) continue
    if (field.file) {
      const url = fileToUrl(field.file)
      if (url) urls.push(url)
      continue
    }
    if (field.existingUrl) urls.push(field.existingUrl)
  }
  return urls
}
