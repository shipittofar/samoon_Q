import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  deviceId,
  forgetReferral,
  normalizeReferralCode,
  referralLink,
  referralSignupFields,
  rememberReferral,
  storedReferral,
} from '@/lib/referral'
import { getDashboardNav } from '@/modules/registry'
import fa from '@/i18n/locales/fa.json'
import en from '@/i18n/locales/en.json'
import ar from '@/i18n/locales/ar.json'

const root = resolve(__dirname, '..')
const src = (p: string) => readFileSync(resolve(root, p), 'utf8')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

function get(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj)
}

describe('referral code kept in the browser', () => {
  beforeEach(() => localStorage.clear())

  it('normalizes codes to letters and digits', () => {
    expect(normalizeReferralCode(' sara-2026 ')).toBe('SARA2026')
    expect(normalizeReferralCode(null)).toBe('')
  })

  it('keeps a link code for the program days, then forgets it', () => {
    rememberReferral('abc1234', { fromLink: true, days: 30 })
    expect(storedReferral()).toMatchObject({ code: 'ABC1234', fromLink: true })
    const fields = referralSignupFields()
    expect(fields).toMatchObject({ referral_code: 'ABC1234', referral_from_link: true })
    expect(fields.device_id).toBe(deviceId())
    vi.useFakeTimers()
    vi.setSystemTime(Date.now() + 31 * 86_400_000)
    expect(storedReferral()).toBeNull()
    vi.useRealTimers()
  })

  it('sends nothing without a code and forgets after signup', () => {
    expect(referralSignupFields()).toEqual({})
    rememberReferral('XYZ9876', { fromLink: false })
    forgetReferral()
    expect(storedReferral()).toBeNull()
  })

  it('builds the /r/ link', () => {
    expect(referralLink('ABC1234', 'https://samoon.test')).toBe('https://samoon.test/r/ABC1234')
  })
})

describe('referral wiring', () => {
  it('register sends the kept code and forgets it afterwards', () => {
    const auth = src('services/auth.service.ts')
    expect(auth).toContain('{ ...referralSignupFields(), ...data }')
    expect(auth).toContain('forgetReferral()')
  })

  it('both signup profile forms offer the invite code field', () => {
    expect(src('components/auth/AuthSessionPanel.tsx')).toContain('<ReferralCodeField />')
    expect(src('app/complete-profile/page.tsx')).toContain('<ReferralCodeField />')
  })

  it('dashboard and superuser menus link to referrals', () => {
    expect(getDashboardNav().some((i) => i.href === '/dashboard/referrals')).toBe(true)
    expect(src('components/superadmin/SuperuserNav.tsx')).toContain("'/console/platform/referrals'")
  })

  it('every referrals.* key used in the code exists in fa, en and ar', () => {
    const sources = [
      ...files(resolve(root, 'components/referrals')),
      resolve(root, 'app/dashboard/referrals/page.tsx'),
      resolve(root, 'app/console/platform/referrals/page.tsx'),
    ].map((p) => readFileSync(p, 'utf8'))
    // Several components in one file may bind `t` to different namespaces:
    // a key is fine when it exists under one of them.
    const uses: { key: string; namespaces: string[] }[] = []
    for (const text of sources) {
      const byFn = new Map<string, string[]>()
      for (const m of text.matchAll(/(\w+) = useTranslations\('(referrals[\w.]*)'\)/g)) {
        byFn.set(m[1], [...(byFn.get(m[1]) ?? []), m[2]])
      }
      for (const [fn, namespaces] of byFn) {
        for (const m of text.matchAll(new RegExp(`\\b${fn}\\('([\\w.]+)'`, 'g'))) uses.push({ key: m[1], namespaces })
      }
    }
    expect(uses.length).toBeGreaterThan(100)
    for (const [name, locale] of Object.entries({ fa, en, ar })) {
      const missing = uses
        .filter(({ key, namespaces }) => !namespaces.some((ns) => typeof get(locale, `${ns}.${key}`) === 'string'))
        .map(({ key }) => key)
      expect(missing, name).toEqual([])
    }
    for (const status of ['pending', 'qualified', 'review', 'rewarded', 'rejected', 'reversed', 'expired']) {
      expect(typeof get(fa, `referrals.status.${status}`)).toBe('string')
    }
    expect(get(fa, 'wallet.kind.referral_reward')).toBeTruthy()
  })
})
