/**
 * Invite code remembered in this browser between the invite link (/r/CODE)
 * and signup, for as many days as the program says. register() in
 * auth.service sends it with the new account; the server decides the rest.
 */
const REF_KEY = 'samoon_referral'
const DEVICE_KEY = 'samoon_device_id'
const DAY_MS = 86_400_000

export interface StoredReferral {
  code: string
  fromLink: boolean
  expiresAt: number
}

export function normalizeReferralCode(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20)
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function rememberReferral(code: string, { fromLink, days = 30 }: { fromLink: boolean; days?: number }): void {
  const value = normalizeReferralCode(code)
  const store = storage()
  if (!store) return
  if (!value) {
    store.removeItem(REF_KEY)
    return
  }
  const entry: StoredReferral = { code: value, fromLink, expiresAt: Date.now() + Math.max(1, days) * DAY_MS }
  store.setItem(REF_KEY, JSON.stringify(entry))
}

export function storedReferral(): StoredReferral | null {
  const store = storage()
  const raw = store?.getItem(REF_KEY)
  if (!raw) return null
  try {
    const entry = JSON.parse(raw) as StoredReferral
    if (!entry.code || typeof entry.expiresAt !== 'number' || entry.expiresAt < Date.now()) {
      store?.removeItem(REF_KEY)
      return null
    }
    return entry
  } catch {
    store?.removeItem(REF_KEY)
    return null
  }
}

export function forgetReferral(): void {
  storage()?.removeItem(REF_KEY)
}

/** A random id for this browser (fraud checks only; no personal data). */
export function deviceId(): string {
  const store = storage()
  if (!store) return ''
  let id = store.getItem(DEVICE_KEY)
  if (!id) {
    id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
    store.setItem(DEVICE_KEY, id)
  }
  return id
}

export function referralLink(code: string, origin?: string): string {
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '')
  return `${base}/r/${encodeURIComponent(code)}`
}

/** What register() adds to the signup body (nothing when no code is kept). */
export function referralSignupFields(): { referral_code?: string; referral_from_link?: boolean; device_id?: string } {
  const entry = storedReferral()
  if (!entry) return {}
  return { referral_code: entry.code, referral_from_link: entry.fromLink, device_id: deviceId() }
}
