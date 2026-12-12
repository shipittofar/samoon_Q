/**
 * Origin joined to bare storage keys. The storage connection (bucket, endpoint,
 * public base URL) is a server setting edited by superusers at
 * /console/platform/storage; the server sends the resulting origin with the
 * upload rules (GET /platform/upload-policies/ → mediaBaseUrl) and that wins.
 * NEXT_PUBLIC_MEDIA_BASE_URL and the default are used only until it arrives.
 */
const DEFAULT_MEDIA_BASE_URL = 'https://cdn.samoon.app'

let serverMediaBaseUrl = ''

/** The origin the server reports for stored files (from the console's storage settings). */
export function setServerMediaBaseUrl(value: string | null | undefined): void {
  serverMediaBaseUrl = typeof value === 'string' ? trimTrailingSlash(value.trim()) : ''
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/$/, '')
}

/** Resolved media/CDN origin for storage keys — the console's setting, then env, then the default. */
export function getMediaBaseUrl(): string {
  if (serverMediaBaseUrl) return serverMediaBaseUrl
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
