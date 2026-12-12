/**
 * Origin joined to bare storage keys when NEXT_PUBLIC_MEDIA_BASE_URL is unset.
 * The storage connection itself (bucket, public base URL) is a server setting
 * edited by superusers at /console/platform/storage.
 */
const DEFAULT_MEDIA_BASE_URL = 'https://cdn.samoon.app'

function trimTrailingSlash(value: string): string {
  return value.replace(/\/$/, '')
}

/** Resolved media/CDN origin for storage keys — env first, then the default. */
export function getMediaBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_MEDIA_BASE_URL?.trim()
  if (fromEnv) return trimTrailingSlash(fromEnv)

  return DEFAULT_MEDIA_BASE_URL
}

function isPassThroughMediaUrl(value: string): boolean {
  return (
    /^https?:\/\//i.test(value) ||
    value.startsWith('/') ||
    value.startsWith('blob:') ||
    value.startsWith('data:')
  )
}

/**
 * Canonical MenuItem image resolver.
 * Storage keys (e.g. `menu_items/abc.webp`) are joined to the configured media base URL.
 */
/** True when next/image cannot optimize the URL (blob, data, or empty). */
export function isUnoptimizedMediaUrl(path: string | null | undefined): boolean {
  if (!path) return true
  return path.startsWith('blob:') || path.startsWith('data:')
}

export function resolveMediaUrl(path: string | null | undefined): string {
  if (!path) return ''
  const trimmed = path.trim()
  if (!trimmed) return ''
  if (isPassThroughMediaUrl(trimmed)) return trimmed

  const base = getMediaBaseUrl()
  if (!base) return trimmed

  const relative = trimmed.replace(/^\/+/, '')
  return `${base}/${relative}`
}
