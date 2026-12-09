/**
 * Loyalty club (phase 3): points per business, earned on the server only;
 * a reward gives a code staff mark used at the counter; tiers by lifetime
 * points. Covers the service (mock mode), the customer and console pages,
 * and where the club shows up (lock lifted, nav, live updates, texts).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NextIntlClientProvider } from 'next-intl'
import React from 'react'
import en from '@/i18n/locales/en.json'
import fa from '@/i18n/locales/fa.json'
import ar from '@/i18n/locales/ar.json'

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_USE_MOCK = 'true'
})

const GLOW = 'tenant-glow-studio-01'
const SAMOON = 'tenant-samoon-01'

const h = vi.hoisted(() => ({
  signedIn: true,
  perms: new Set<string>(['loyalty.view', 'loyalty.manage']),
  flags: {} as Record<string, boolean>,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/loyalty',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/stores', () => ({
  useAuthStore: (sel?: (s: object) => unknown) => {
    const s = { isAuthenticated: h.signedIn, isLoading: false, user: null }
    return sel ? sel(s) : s
  },
  useBranchStore: (sel?: (s: object) => unknown) => {
    const s = { activeBranch: { id: 'branch-glow-01', currency: 'IRT' } }
    return sel ? sel(s) : s
  },
  useTenantStore: (sel?: (s: object) => unknown) => {
    const s = { tenant: { id: GLOW, name: 'Glow Studio' }, featureFlags: h.flags }
    return sel ? sel(s) : s
  },
}))
vi.mock('@/hooks/console-workspace', () => ({ useConsoleTenantId: () => GLOW }))
vi.mock('@/hooks', () => ({
  usePermission: (p: string) => h.perms.has(p),
  useConsoleBranchId: () => 'branch-glow-01',
}))
vi.mock('@/components/auth/PermissionGuard', () => ({ PermissionGuard: ({ children }: { children: React.ReactNode }) => <>{children}</> }))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

import { loyaltyService, consoleLoyaltyService } from '@/services/loyalty.service'
import { ENDPOINTS } from '@/services/endpoints'
import { tierAllows, tierFor } from '@/types/loyalty'
import { ClubView } from '@/components/loyalty/ClubView'
import ConsoleLoyaltyPage from '@/app/console/loyalty/page'
import { ClubBanner } from '@/components/loyalty/ClubBanner'
import { CodeCheckButton } from '@/components/loyalty/CodeCheck'

const MESSAGES = { en, fa, ar }
function wrap(ui: React.ReactNode, locale: 'en' | 'fa' | 'ar' = 'en') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="Asia/Tehran">{ui}</NextIntlClientProvider>
    </QueryClientProvider>,
  )
}
const code = (err: unknown) => (err as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code

beforeEach(() => {
  loyaltyService._resetMockStore()
  h.signedIn = true
  h.perms = new Set(['loyalty.view', 'loyalty.manage'])
  h.flags = {}
})

describe('tiers', () => {
  it('reach a tier by lifetime points; a reward needs its tier or higher', () => {
    const t = { silver_at: 1000, gold_at: 5000, platinum_at: 15000 }
    expect([0, 999, 1000, 4999, 5000, 15000].map((n) => tierFor(n, t))).toEqual(['bronze', 'bronze', 'silver', 'silver', 'gold', 'platinum'])
    expect(tierAllows('silver', '')).toBe(true)
    expect(tierAllows('silver', 'gold')).toBe(false)
    expect(tierAllows('platinum', 'gold')).toBe(true)
  })
})

describe('service', () => {
  it('talks to the per-business API and has no way to add points from the browser', () => {
    expect(ENDPOINTS.LOYALTY.CLUB('t1')).toBe('/loyalty/tenants/t1/')
    expect(ENDPOINTS.LOYALTY.REDEEM('t1', 'r1')).toBe('/loyalty/tenants/t1/rewards/r1/redeem/')
    expect(ENDPOINTS.LOYALTY.CODE_USE('t1', 'x')).toBe('/loyalty/console/tenants/t1/codes/x/use/')
    expect(Object.keys(ENDPOINTS.LOYALTY).some((k) => k.includes('EARN'))).toBe(false)
    expect('earnPoints' in loyaltyService || 'earn' in loyaltyService).toBe(false)
  })

  it('redeem gives a code and takes the points; giving it back returns them once', async () => {
    const before = await loyaltyService.club(GLOW)
    expect(before.tier).toBe('silver')
    const reward = before.rewards.find((r) => r.points_cost === 200)!
    const row = await loyaltyService.redeem(GLOW, reward.id)
    expect(row.code).toMatch(/^[A-Z2-9]{6}$/)
    const after = await loyaltyService.club(GLOW)
    expect(after.points).toBe(before.points - 200)
    expect(after.lifetime_points).toBe(before.lifetime_points)
    expect(after.codes.map((c) => c.code)).toEqual([row.code])

    await loyaltyService.giveBack(row.id)
    expect((await loyaltyService.club(GLOW)).points).toBe(before.points)
    await expect(loyaltyService.giveBack(row.id)).rejects.toSatisfy((e) => code(e) === 'redemption_closed')
    const history = await loyaltyService.transactions(GLOW)
    expect(history.results.slice(0, 2).map((t) => t.type)).toEqual(['return', 'redeem'])
  })

  it('refuses rewards above my tier or my points, and when the club is off', async () => {
    const club = await loyaltyService.club(GLOW)
    const gold = club.rewards.find((r) => r.minimum_tier === 'gold')!
    await expect(loyaltyService.redeem(GLOW, gold.id)).rejects.toSatisfy((e) => code(e) === 'reward_tier_too_low')
    const big = await consoleLoyaltyService.saveReward(GLOW, { name: 'Big', points_cost: 99999 })
    await expect(loyaltyService.redeem(GLOW, big.id)).rejects.toSatisfy((e) => code(e) === 'not_enough_points')
    const program = await consoleLoyaltyService.program(GLOW)
    await consoleLoyaltyService.saveProgram(GLOW, { ...program, enabled: false })
    const off = await loyaltyService.club(GLOW)
    expect(off.rewards).toEqual([])
    await expect(loyaltyService.redeem(GLOW, big.id)).rejects.toSatisfy((e) => code(e) === 'loyalty_disabled')
  })

  it('each business keeps its own points', async () => {
    const samoonBefore = (await loyaltyService.club(SAMOON)).points
    const glow = await loyaltyService.club(GLOW)
    await loyaltyService.redeem(GLOW, glow.rewards[0].id)
    expect((await loyaltyService.club(SAMOON)).points).toBe(samoonBefore)
    const clubs = await loyaltyService.myClubs()
    expect(new Set(clubs.map((c) => c.tenant_id)).size).toBe(clubs.length)
  })

  it('console: a code is checked and used once, only at its own business', async () => {
    const club = await loyaltyService.club(GLOW)
    const row = await loyaltyService.redeem(GLOW, club.rewards[0].id)
    const found = await consoleLoyaltyService.lookupCode(GLOW, row.code.toLowerCase())
    expect(found.status).toBe('issued')
    await expect(consoleLoyaltyService.lookupCode(SAMOON, row.code)).rejects.toSatisfy((e) => code(e) === 'redemption_not_found')
    expect((await consoleLoyaltyService.useCode(GLOW, row.id, 'branch-glow-01')).status).toBe('used')
    await expect(consoleLoyaltyService.useCode(GLOW, row.id)).rejects.toSatisfy((e) => code(e) === 'redemption_closed')
    await expect(loyaltyService.giveBack(row.id)).rejects.toSatisfy((e) => code(e) === 'redemption_closed')
    const stats = await consoleLoyaltyService.stats(GLOW)
    expect(stats.codes_used_30d).toBe(1)
  })

  it('console: rules need rising tiers; members can be found and corrected but not below zero', async () => {
    const program = await consoleLoyaltyService.program(GLOW)
    await expect(consoleLoyaltyService.saveProgram(GLOW, { ...program, gold_at: 500 })).rejects.toBeTruthy()
    const saved = await consoleLoyaltyService.saveProgram(GLOW, { ...program, spend_per_point: { IRT: '5000' }, expiry_months: 6 })
    expect(saved.rates.USD).toBe('1')
    expect(saved.rates.IRT).toBe('5000')

    const all = await consoleLoyaltyService.members(GLOW)
    expect(all.count).toBeGreaterThan(1)
    const alice = await consoleLoyaltyService.members(GLOW, { search: 'alice' })
    expect(alice.results.map((m) => m.name)).toEqual(['Alice Johnson'])
    expect((await consoleLoyaltyService.member(GLOW, 'pu-001'))?.name).toBe('Alice Johnson')
    expect((await consoleLoyaltyService.member(GLOW, '1'))?.name).toBe('Alice Johnson')

    const m = alice.results[0]
    const more = await consoleLoyaltyService.adjust(GLOW, m.id, 100, 'Welcome back')
    expect(more.points).toBe(m.points + 100)
    expect(more.lifetime_points).toBe(m.lifetime_points + 100)
    await expect(consoleLoyaltyService.adjust(GLOW, m.id, -(more.points + 1), 'x')).rejects.toSatisfy((e) => code(e) === 'not_enough_points')
  })
})

describe('customer page', () => {
  it('shows points, tier progress and rewards; spending gives a code to show staff', async () => {
    const user = userEvent.setup()
    wrap(<ClubView tenantId={GLOW} />)
    const card = await screen.findByTestId('club-points')
    expect(within(card).getByText('640 points')).toBeTruthy()
    expect(within(card).getByText('Silver')).toBeTruthy()
    expect(within(card).getByText('3,660 more points to Gold')).toBeTruthy()
    expect(within(card).getByText('1,340 points earned in total')).toBeTruthy()
    expect(within(card).getByText(/1 point for every 10,000 Toman/)).toBeTruthy()

    const rewards = await screen.findAllByTestId('club-reward')
    const gold = rewards.find((r) => within(r).queryByText('Gold guest gift'))!
    expect(within(gold).getByText('For Gold members and up')).toBeTruthy()
    const drink = rewards.find((r) => within(r).queryByText('Free drink'))!
    await user.click(within(drink).getByRole('button', { name: 'Get it' }))
    await user.click(await screen.findByRole('button', { name: 'Spend points' }))
    const issued = await screen.findByTestId('issued-code', {}, { timeout: 3000 })
    expect(issued.textContent).toMatch(/^[A-Z2-9]{6}$/)
    await user.click(screen.getByRole('button', { name: 'Done' }))
    const codes = await screen.findAllByTestId('club-code', {}, { timeout: 3000 })
    expect(within(codes[0]).getByText(issued.textContent!)).toBeTruthy()
    await waitFor(() => expect(within(screen.getByTestId('club-points')).getByText('440 points')).toBeTruthy(), { timeout: 3000 })
  })

  it('asks to sign in first, and speaks Persian', async () => {
    h.signedIn = false
    const { unmount } = wrap(<ClubView tenantId={GLOW} />)
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login')
    unmount()
    h.signedIn = true
    wrap(<ClubView tenantId={GLOW} />, 'fa')
    const card = await screen.findByTestId('club-points')
    expect(within(card).getByText('۶۴۰ امتیاز')).toBeTruthy()
    expect(within(card).getByText('نقره‌ای')).toBeTruthy()
  })
})

describe('console page', () => {
  it('checks a customer code and marks it used', async () => {
    const club = await loyaltyService.club(GLOW)
    const row = await loyaltyService.redeem(GLOW, club.rewards[0].id)
    const user = userEvent.setup()
    wrap(<ConsoleLoyaltyPage />)
    expect(await screen.findByText('Club is on')).toBeTruthy()
    await user.type(screen.getByRole('textbox', { name: "Check a customer's code" }), row.code)
    await user.click(screen.getByRole('button', { name: 'Check' }))
    const result = await screen.findByTestId('code-result', {}, { timeout: 3000 })
    await user.click(within(result).getByRole('button', { name: 'Mark used' }))
    await waitFor(() => expect(within(screen.getByTestId('code-result')).getByText('Used')).toBeTruthy(), { timeout: 3000 })
  })

  it('when the business has the loyalty module off, it says where to turn it on', () => {
    h.flags = { 'loyalty.enabled': false }
    h.perms = new Set(['loyalty.manage', 'settings.manage'])
    wrap(<ConsoleLoyaltyPage />)
    expect(screen.getByTestId('loyalty-module-off')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open features' }).getAttribute('href')).toBe('/console/settings/feature-flags')
    expect(screen.queryByRole('button', { name: 'Check' })).toBeNull()
  })

  it('cashiers only check codes; club managers see the tabs and can edit rules', async () => {
    h.perms = new Set(['orders.manage'])
    const { unmount } = wrap(<ConsoleLoyaltyPage />)
    expect(screen.getByRole('button', { name: 'Check' })).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
    unmount()

    h.perms = new Set(['loyalty.view', 'loyalty.manage'])
    const user = userEvent.setup()
    wrap(<ConsoleLoyaltyPage />)
    await user.click(screen.getByRole('tab', { name: 'Members' }))
    expect((await screen.findAllByTestId('club-member', {}, { timeout: 3000 })).length).toBeGreaterThan(1)
    await user.click(screen.getByRole('tab', { name: 'Rules' }))
    const gold = await screen.findByLabelText('Gold from', {}, { timeout: 3000 })
    await user.clear(gold)
    await user.type(gold, '6000')
    await user.click(screen.getByRole('button', { name: 'Save rules' }))
    await waitFor(async () => expect((await consoleLoyaltyService.program(GLOW)).gold_at).toBe(6000), { timeout: 3000 })
  })
})

describe('around the club', () => {
  it('my clubs can say the points earned since a time (the day route summary)', async () => {
    const clubs = await loyaltyService.myClubs(new Date(Date.now() - 3 * 86_400_000).toISOString())
    expect(clubs.find((c) => c.tenant_id === GLOW)?.earned_since).toBe(120)
    expect((await loyaltyService.myClubs()).every((c) => c.earned_since === undefined)).toBe(true)
  })

  it('the business page invites guests to the club and shows members their points', async () => {
    h.signedIn = false
    const first = wrap(<ClubBanner tenantId={GLOW} href="/glow-studio/main/loyalty" />)
    const banner = await screen.findByTestId('club-banner', {}, { timeout: 3000 })
    expect(banner.getAttribute('href')).toBe('/glow-studio/main/loyalty')
    expect(banner.textContent).toContain('1 point for every')
    expect(banner.textContent).toContain('Join')
    first.unmount()
    h.signedIn = true
    wrap(<ClubBanner tenantId={GLOW} href="/glow-studio/main/loyalty" />, 'fa')
    const member = await screen.findByTestId('club-banner', {}, { timeout: 3000 })
    expect(member.textContent).toContain('۶۴۰ امتیاز دارید')
    expect(member.textContent).toContain('دیدن باشگاه')
  })

  it('no banner while the club or the loyalty module is off', async () => {
    h.flags = { 'loyalty.enabled': false }
    const spy = vi.spyOn(loyaltyService, 'club')
    const first = wrap(<ClubBanner tenantId={GLOW} href="/x" />)
    expect(first.container.textContent).toBe('')
    expect(spy).not.toHaveBeenCalled()
    first.unmount()
    h.flags = {}
    const program = await consoleLoyaltyService.program(GLOW)
    await consoleLoyaltyService.saveProgram(GLOW, { ...program, enabled: false })
    wrap(<ClubBanner tenantId={GLOW} href="/x" />)
    await waitFor(() => expect(spy).toHaveBeenCalled())
    await spy.mock.results[0]!.value
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByTestId('club-banner')).toBeNull()
    spy.mockRestore()
  })

  it('staff who manage orders check a code from the order screens', async () => {
    h.perms = new Set(['orders.create'])
    const first = wrap(<CodeCheckButton />)
    expect(screen.queryByTestId('code-check-button')).toBeNull()
    first.unmount()
    h.perms = new Set(['orders.manage'])
    h.flags = { 'loyalty.enabled': false }
    const second = wrap(<CodeCheckButton />)
    expect(screen.queryByTestId('code-check-button')).toBeNull()
    second.unmount()
    h.flags = {}
    const club = await loyaltyService.club(GLOW)
    const row = await loyaltyService.redeem(GLOW, club.rewards[0]!.id)
    const user = userEvent.setup()
    wrap(<CodeCheckButton />)
    await user.click(screen.getByRole('button', { name: 'Reward code' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByRole('textbox', { name: "Check a customer's code" }), row.code)
    await user.click(within(dialog).getByRole('button', { name: 'Check' }))
    const result = await within(dialog).findByTestId('code-result', {}, { timeout: 3000 })
    expect(within(result).getByRole('button', { name: 'Mark used' })).toBeTruthy()
  })
})

describe('wiring', () => {
  it('the club is open, in the customer dashboard, and refreshes live', async () => {
    const { isFeatureLocked, isLockedRoute } = await import('@/config/locked-features')
    expect(isFeatureLocked('loyalty')).toBe(false)
    for (const p of ['/loyalty', '/console/loyalty', '/cafe-sara/main/loyalty', '/dashboard/loyalty']) expect(isLockedRoute(p)).toBe(false)
    const { getDashboardNav, CAFE_MODULE, MOBILE_CAFE_MODULE } = await import('@/modules/registry')
    expect(getDashboardNav().some((n) => n.href === '/dashboard/loyalty')).toBe(true)
    expect(CAFE_MODULE.capabilities?.optional).toContain('loyalty')
    expect(MOBILE_CAFE_MODULE.capabilities?.defaultEnabled).toContain('loyalty')
    const { TOPIC_QUERY_KEYS, ALL_TOPICS } = await import('@/lib/live-updates')
    expect(ALL_TOPICS).toContain('loyalty')
    expect(TOPIC_QUERY_KEYS.loyalty).toContainEqual(['loyalty'])
  })

  it('every loyalty text exists in all three languages', () => {
    const keys = (o: object, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    for (const ns of ['loyalty', 'loyaltyConsole']) {
      const want = keys((en as Record<string, object>)[ns]).sort()
      for (const lang of [fa, ar]) expect(keys((lang as Record<string, object>)[ns]).sort()).toEqual(want)
    }
    for (const lang of [en, fa, ar]) expect((lang.dashboard as Record<string, unknown>).loyaltyClubs).toBeTruthy()
    for (const lang of [en, fa, ar]) {
      for (const k of ['summaryPointsTitle', 'summaryPointsEarned', 'summaryPointsBalance', 'summaryPointsLink']) {
        expect((lang.planner as Record<string, unknown>)[k]).toBeTruthy()
      }
    }
  })
})
