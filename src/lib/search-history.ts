/**
 * Search history — places picked in Discover's "Where" and words typed in
 * search boxes.
 *
 * Signed-in customers: kept on the server (services/search-history), most
 * used first. Guests: kept in a cookie on their own device (one cookie per
 * list), most recent first; it moves to their account when they sign in.
 * Every entry can be removed, and each list cleared.
 */

export type SearchHistoryKind = 'place' | 'query'
export type SearchHistoryScope = 'where' | 'discover' | 'menu'

export interface SearchHistoryEntry {
  /** Server id; null for a guest's entry. */
  id: number | null
  label: string
  count: number
  /** Epoch milliseconds. */
  lastUsedAt: number
}

/** Entries a guest's cookie keeps per list (cookies hold ~4 KB). */
export const GUEST_MAX_ENTRIES = 8
const MAX_LABEL = 60
const COOKIE_DAYS = 365

export const SEARCH_HISTORY_LISTS: ReadonlyArray<{ kind: SearchHistoryKind; scope: SearchHistoryScope }> = [
  { kind: 'place', scope: 'where' },
  { kind: 'query', scope: 'discover' },
  { kind: 'query', scope: 'menu' },
]

/** Where each list lived before (localStorage), read once into the cookie. */
const LEGACY_KEYS: Record<string, string> = {
  'place:where': 'samoon-recent-cities',
  'query:discover': 'samoon-recent-searches-discover',
  'query:menu': 'samoon-recent-searches-menu',
}

const cookieName = (kind: SearchHistoryKind, scope: SearchHistoryScope) => `samoon_sh_${kind}_${scope}`

/** Same search typed differently ("اسلام آباد" / "اسلام‌آباد") is one entry. */
export function searchKey(label: string): string {
  return label
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/‌/g, ' ')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function encode(value: unknown): string {
  const json = JSON.stringify(value)
  const bytes = new TextEncoder().encode(json)
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return btoa(binary)
}

function decode(raw: string): unknown {
  const binary = atob(raw)
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(bytes))
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const hit = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`))
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null
}

function writeCookie(name: string, value: string | null) {
  if (typeof document === 'undefined') return
  const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? ';Secure' : ''
  document.cookie = value
    ? `${name}=${encodeURIComponent(value)};path=/;max-age=${COOKIE_DAYS * 86400};SameSite=Lax${secure}`
    : `${name}=;path=/;max-age=0;SameSite=Lax${secure}`
}

function sanitize(list: unknown): SearchHistoryEntry[] {
  if (!Array.isArray(list)) return []
  const out: SearchHistoryEntry[] = []
  for (const row of list) {
    const label = typeof row?.l === 'string' ? row.l.trim().slice(0, MAX_LABEL) : ''
    if (!label) continue
    out.push({
      id: null,
      label,
      count: Math.max(1, Math.min(Number(row.c) || 1, 999)),
      lastUsedAt: Number(row.t) || 0,
    })
  }
  return out.slice(0, GUEST_MAX_ENTRIES)
}

function readLegacy(kind: SearchHistoryKind, scope: SearchHistoryScope): SearchHistoryEntry[] {
  const key = LEGACY_KEYS[`${kind}:${scope}`]
  if (!key || typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    localStorage.removeItem(key)
    const list = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    const now = Date.now()
    // Newest first, as they were kept.
    return list
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .slice(0, GUEST_MAX_ENTRIES)
      .map((label, i) => ({ id: null, label: label.trim().slice(0, MAX_LABEL), count: 1, lastUsedAt: now - i * 1000 }))
  } catch {
    return []
  }
}

/** A guest's list, most recent first. */
export function readGuestHistory(kind: SearchHistoryKind, scope: SearchHistoryScope): SearchHistoryEntry[] {
  const raw = readCookie(cookieName(kind, scope))
  if (raw) {
    try {
      return sanitize(decode(raw)).sort((a, b) => b.lastUsedAt - a.lastUsedAt)
    } catch {
      writeCookie(cookieName(kind, scope), null)
      return []
    }
  }
  const legacy = readLegacy(kind, scope)
  if (legacy.length) writeGuestHistory(kind, scope, legacy)
  return legacy
}

export function writeGuestHistory(kind: SearchHistoryKind, scope: SearchHistoryScope, entries: SearchHistoryEntry[]) {
  const kept = entries.slice(0, GUEST_MAX_ENTRIES)
  writeCookie(
    cookieName(kind, scope),
    kept.length ? encode(kept.map((e) => ({ l: e.label.slice(0, MAX_LABEL), c: e.count, t: e.lastUsedAt }))) : null,
  )
}

/** One more use of `label`: it moves to the top (count + 1). */
export function addToGuestHistory(kind: SearchHistoryKind, scope: SearchHistoryScope, label: string): SearchHistoryEntry[] {
  const text = label.trim().slice(0, MAX_LABEL)
  const list = readGuestHistory(kind, scope)
  if (!text) return list
  const key = searchKey(text)
  const before = list.find((e) => searchKey(e.label) === key)
  const next = [
    { id: null, label: text, count: (before?.count ?? 0) + 1, lastUsedAt: Date.now() },
    ...list.filter((e) => searchKey(e.label) !== key),
  ]
  writeGuestHistory(kind, scope, next)
  return next.slice(0, GUEST_MAX_ENTRIES)
}

export function removeFromGuestHistory(kind: SearchHistoryKind, scope: SearchHistoryScope, label: string): SearchHistoryEntry[] {
  const key = searchKey(label)
  const next = readGuestHistory(kind, scope).filter((e) => searchKey(e.label) !== key)
  writeGuestHistory(kind, scope, next)
  return next
}

export function clearGuestHistory(kind: SearchHistoryKind, scope: SearchHistoryScope) {
  writeCookie(cookieName(kind, scope), null)
}

/** Every guest list, for moving into the account on sign-in. */
export function takeAllGuestHistory(): Array<{ kind: SearchHistoryKind; scope: SearchHistoryScope; entries: SearchHistoryEntry[] }> {
  return SEARCH_HISTORY_LISTS.map(({ kind, scope }) => ({ kind, scope, entries: readGuestHistory(kind, scope) })).filter(
    (l) => l.entries.length > 0,
  )
}
