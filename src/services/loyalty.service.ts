/**
 * Loyalty club (phase 3): points per business.
 *
 * Points are earned on the server only (an order done, an appointment
 * completed) and taken back on a refund, so there is no "earn" call here.
 * Redeeming a reward returns a short code; staff mark it used in the console
 * and apply the reward in person.
 *
 * NEXT_PUBLIC_USE_MOCK: an in-memory club per business, kept for the session.
 */
import api from './axios.instance'
import { ENDPOINTS } from './endpoints'
import { MOCK_LOYALTY_ACCOUNTS, MOCK_PLATFORM_USERS } from '@/lib/mock-data'
import {
  LOYALTY_TIERS,
  tierAllows,
  tierFor,
  type ClubMember,
  type ClubReward,
  type ClubStats,
  type ClubSummary,
  type ClubTransaction,
  type ClubTransactionType,
  type LoyaltyProgram,
  type LoyaltyProgramInput,
  type LoyaltyTier,
  type MyClub,
  type Paged,
  type Redemption,
  type RewardInput,
  type TierProgress,
} from '@/types/loyalty'

const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === 'true'
const delay = (ms = 300) => new Promise<void>((r) => setTimeout(r, ms))

// ── Mock store ───────────────────────────────────────────────────────────────

const DEFAULT_RATES: Record<string, string> = { IRT: '10000', IRR: '100000', USD: '1', EUR: '1', USDT: '1' }
const MOCK_NAMES: Record<string, { name: string; slug: string }> = {
  'tenant-glow-studio-01': { name: 'Glow Studio', slug: 'glow-studio' },
  'tenant-samoon-01': { name: 'Samoon', slug: 'samoon' },
  'tenant-brew-cafe-01': { name: 'Brew Cafe', slug: 'brew-cafe' },
}
/** The signed-in customer in mock mode. */
const ME = 'me'

interface MockAccount {
  id: string
  tenant_id: string
  user_id: string
  name: string
  phone: string
  points: number
  lifetime_points: number
  last_activity_at: string | null
}
interface MockRedemption extends Redemption {
  tenant_id: string
  account_id: string
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
let seq = 0
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`
const newCode = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * abc.length)]).join('')
}

function freshStore() {
  const programs = new Map<string, LoyaltyProgram>()
  const rewards = new Map<string, ClubReward[]>()
  const accounts: MockAccount[] = []
  const transactions = new Map<string, ClubTransaction[]>()
  const redemptions: MockRedemption[] = []
  return { programs, rewards, accounts, transactions, redemptions }
}
let store = freshStore()

function seedTenant(tenantId: string) {
  if (store.programs.has(tenantId)) return
  store.programs.set(tenantId, {
    enabled: true, spend_per_point: {}, rates: { ...DEFAULT_RATES },
    silver_at: 1000, gold_at: 5000, platinum_at: 15000, expiry_months: 0,
  })
  store.rewards.set(tenantId, [
    { id: `${tenantId}-rw-1`, name: 'Free drink', description: 'Any drink on the menu.', points_cost: 200, minimum_tier: '', active: true, expires_at: null, sort_order: 0, created_at: daysAgo(60) },
    { id: `${tenantId}-rw-2`, name: '10% off one visit', description: 'Show the code before you pay.', points_cost: 500, minimum_tier: '', active: true, expires_at: null, sort_order: 1, created_at: daysAgo(60) },
    { id: `${tenantId}-rw-3`, name: 'Gold guest gift', description: 'A small gift for our gold members.', points_cost: 800, minimum_tier: 'gold', active: true, expires_at: null, sort_order: 2, created_at: daysAgo(30) },
  ])
  const base = MOCK_LOYALTY_ACCOUNTS.filter((a) => a.tenantId === tenantId)
  const source = base.length ? base : MOCK_LOYALTY_ACCOUNTS.filter((a) => a.tenantId === 'tenant-samoon-01')
  for (const a of source) {
    const u = MOCK_PLATFORM_USERS.find((p) => p.id === a.userId)
    store.accounts.push({
      id: `${tenantId}:${a.userId}`, tenant_id: tenantId, user_id: a.userId,
      name: u?.name ?? '', phone: u?.phone_number ?? '',
      points: a.points, lifetime_points: a.lifetimePoints, last_activity_at: a.updated_at,
    })
  }
  // The signed-in customer: earned minus spent always equals the balance.
  const glow = tenantId === 'tenant-glow-studio-01'
  const spent = glow
    ? [{ name: 'Free drink', cost: 200, ago: 8 }, { name: '10% off one visit', cost: 500, ago: 20 }]
    : [{ name: 'Free drink', cost: 200, ago: 8 }]
  const lifetime = glow ? 1340 : 520
  const me: MockAccount = {
    id: `${tenantId}:${ME}`, tenant_id: tenantId, user_id: ME, name: 'You', phone: '',
    points: lifetime - spent.reduce((n, r) => n + r.cost, 0), lifetime_points: lifetime, last_activity_at: daysAgo(2),
  }
  store.accounts.push(me)
  store.transactions.set(me.id, [
    { id: nextId('tx'), type: 'earn', points: 120, description: '', order_number: 'A-1042', created_at: daysAgo(2) },
    ...spent.map((r) => ({ id: nextId('tx'), type: 'redeem' as const, points: -r.cost, description: r.name, order_number: null, created_at: daysAgo(r.ago) })),
    { id: nextId('tx'), type: 'earn', points: lifetime - 120, description: '', order_number: 'A-1025', created_at: daysAgo(30) },
  ])
}

function mockAccount(tenantId: string, userId = ME, create = false): MockAccount | undefined {
  seedTenant(tenantId)
  let a = store.accounts.find((x) => x.tenant_id === tenantId && x.user_id === userId)
  if (!a && create) {
    a = { id: `${tenantId}:${userId}`, tenant_id: tenantId, user_id: userId, name: '', phone: '', points: 0, lifetime_points: 0, last_activity_at: null }
    store.accounts.push(a)
  }
  return a
}

function mockProgram(tenantId: string): LoyaltyProgram {
  seedTenant(tenantId)
  return store.programs.get(tenantId)!
}

function mockProgress(p: LoyaltyProgram, lifetime: number): TierProgress {
  const tier = tierFor(lifetime, p)
  const thresholds = { bronze: 0, silver: p.silver_at, gold: p.gold_at, platinum: p.platinum_at }
  const next = LOYALTY_TIERS[LOYALTY_TIERS.indexOf(tier) + 1] ?? null
  return { tier, next_tier: next, points_to_next: next ? Math.max(0, thresholds[next] - lifetime) : 0, thresholds }
}

function mockPost(a: MockAccount, type: ClubTransactionType, points: number, description = '', lifetime = false) {
  a.points += points
  if (lifetime) a.lifetime_points = Math.max(0, a.lifetime_points + points)
  a.last_activity_at = new Date().toISOString()
  const list = store.transactions.get(a.id) ?? []
  list.unshift({ id: nextId('tx'), type, points, description, order_number: null, created_at: a.last_activity_at })
  store.transactions.set(a.id, list)
}

const openRewards = (tenantId: string) =>
  (store.rewards.get(tenantId) ?? [])
    .filter((r) => r.active && (!r.expires_at || new Date(r.expires_at) > new Date()))
    .sort((a, b) => a.sort_order - b.sort_order || a.points_cost - b.points_cost)

function mockMember(a: MockAccount): ClubMember {
  return {
    id: a.id, name: a.name, phone: a.phone, points: a.points, lifetime_points: a.lifetime_points,
    tier: tierFor(a.lifetime_points, mockProgram(a.tenant_id)), last_activity_at: a.last_activity_at,
  }
}

/** A server-shaped refusal, so callers read `error.code` the same way in mock mode. */
function refuse(code: string, status = 400): never {
  throw Object.assign(new Error(code), { response: { status, data: { error: { code } } } })
}

const page = <T,>(rows: T[], p = 1, size = 20): Paged<T> => ({
  count: rows.length,
  next: p * size < rows.length ? String(p + 1) : null,
  previous: p > 1 ? String(p - 1) : null,
  results: rows.slice((p - 1) * size, p * size),
})

// ── Customer ─────────────────────────────────────────────────────────────────

export const loyaltyService = {
  /**
   * Clubs I belong to (businesses with the club on). With `since` (an ISO
   * time, at most two days back) each also says how many points I earned since.
   */
  async myClubs(since?: string): Promise<MyClub[]> {
    if (USE_MOCK) {
      await delay()
      Object.keys(MOCK_NAMES).forEach(seedTenant)
      return store.accounts
        .filter((a) => a.user_id === ME && store.programs.get(a.tenant_id)?.enabled)
        .map((a) => ({
          tenant_id: a.tenant_id, business_name: MOCK_NAMES[a.tenant_id]?.name ?? '', tenant_slug: MOCK_NAMES[a.tenant_id]?.slug ?? '',
          points: a.points, lifetime_points: a.lifetime_points, ...mockProgress(mockProgram(a.tenant_id), a.lifetime_points),
          ...(since
            ? {
                earned_since: (store.transactions.get(a.id) ?? [])
                  .filter((tx) => (tx.type === 'earn' || tx.type === 'reversal') && tx.created_at >= since)
                  .reduce((n, tx) => n + tx.points, 0),
              }
            : {}),
        }))
    }
    const { data } = await api.get<MyClub[]>(ENDPOINTS.LOYALTY.MINE, since ? { params: { since } } : undefined)
    return data
  },

  /** One business's club as I see it (zero points before my first visit). */
  async club(tenantId: string): Promise<ClubSummary> {
    if (USE_MOCK) {
      await delay()
      const p = mockProgram(tenantId)
      const a = mockAccount(tenantId)
      const lifetime = a?.lifetime_points ?? 0
      return {
        tenant_id: tenantId, business_name: MOCK_NAMES[tenantId]?.name ?? '', enabled: p.enabled,
        rates: { ...p.rates }, expiry_months: p.expiry_months,
        points: a?.points ?? 0, lifetime_points: lifetime, ...mockProgress(p, lifetime),
        rewards: p.enabled ? openRewards(tenantId) : [],
        codes: store.redemptions.filter((r) => r.account_id === a?.id && r.status === 'issued'),
      }
    }
    const { data } = await api.get<ClubSummary>(ENDPOINTS.LOYALTY.CLUB(tenantId))
    return data
  },

  async transactions(tenantId: string, p = 1): Promise<Paged<ClubTransaction>> {
    if (USE_MOCK) {
      await delay()
      const a = mockAccount(tenantId)
      return page(a ? store.transactions.get(a.id) ?? [] : [], p)
    }
    const { data } = await api.get<Paged<ClubTransaction>>(ENDPOINTS.LOYALTY.TRANSACTIONS(tenantId), { params: { page: p } })
    return data
  },

  /** Spend points on a reward; returns the code to show staff. */
  async redeem(tenantId: string, rewardId: string): Promise<Redemption> {
    if (USE_MOCK) {
      await delay()
      const p = mockProgram(tenantId)
      if (!p.enabled) refuse('loyalty_disabled')
      const reward = openRewards(tenantId).find((r) => r.id === rewardId)
      if (!reward) refuse('reward_unavailable')
      const a = mockAccount(tenantId, ME, true)!
      if (!tierAllows(tierFor(a.lifetime_points, p), reward.minimum_tier)) refuse('reward_tier_too_low')
      if (a.points < reward.points_cost) refuse('not_enough_points')
      mockPost(a, 'redeem', -reward.points_cost, reward.name)
      const row: MockRedemption = {
        id: nextId('rd'), code: newCode(), reward_name: reward.name, points: reward.points_cost, status: 'issued',
        created_at: new Date().toISOString(), used_at: null, used_branch_name: '', customer_name: a.name, customer_phone: a.phone,
        tenant_id: tenantId, account_id: a.id,
      }
      store.redemptions.unshift(row)
      return row
    }
    const { data } = await api.post<Redemption>(ENDPOINTS.LOYALTY.REDEEM(tenantId, rewardId))
    return data
  },

  /** Give an unused code back for the points. */
  async giveBack(redemptionId: string): Promise<Redemption> {
    if (USE_MOCK) {
      await delay()
      const row = store.redemptions.find((r) => r.id === redemptionId && r.account_id.endsWith(`:${ME}`))
      if (!row) refuse('redemption_not_found', 404)
      if (row.status !== 'issued') refuse('redemption_closed')
      row.status = 'returned'
      const a = store.accounts.find((x) => x.id === row.account_id)!
      mockPost(a, 'return', row.points, row.reward_name)
      return row
    }
    const { data } = await api.post<Redemption>(ENDPOINTS.LOYALTY.GIVE_BACK(redemptionId))
    return data
  },

  /** Mock mode only: start over (tests). */
  _resetMockStore() {
    store = freshStore()
  },
}

// ── Console ──────────────────────────────────────────────────────────────────

export const consoleLoyaltyService = {
  async program(tenantId: string): Promise<LoyaltyProgram> {
    if (USE_MOCK) {
      await delay()
      return { ...mockProgram(tenantId) }
    }
    const { data } = await api.get<LoyaltyProgram>(ENDPOINTS.LOYALTY.PROGRAM(tenantId))
    return data
  },

  async saveProgram(tenantId: string, input: LoyaltyProgramInput): Promise<LoyaltyProgram> {
    if (USE_MOCK) {
      await delay()
      if (!(input.silver_at < input.gold_at && input.gold_at < input.platinum_at)) refuse('validation_error')
      const next: LoyaltyProgram = { ...input, rates: { ...DEFAULT_RATES, ...input.spend_per_point } }
      store.programs.set(tenantId, next)
      return { ...next }
    }
    const { data } = await api.put<LoyaltyProgram>(ENDPOINTS.LOYALTY.PROGRAM(tenantId), input)
    return data
  },

  async stats(tenantId: string): Promise<ClubStats> {
    if (USE_MOCK) {
      await delay()
      seedTenant(tenantId)
      const p = mockProgram(tenantId)
      const rows = store.accounts.filter((a) => a.tenant_id === tenantId)
      const since = Date.now() - 30 * 86_400_000
      const txs = rows.flatMap((a) => (store.transactions.get(a.id) ?? []).filter((t) => new Date(t.created_at).getTime() >= since))
      const byTier = Object.fromEntries(LOYALTY_TIERS.map((t) => [t, 0])) as Record<LoyaltyTier, number>
      rows.forEach((a) => { byTier[tierFor(a.lifetime_points, p)] += 1 })
      const codes = store.redemptions.filter((r) => r.tenant_id === tenantId)
      return {
        members: rows.length,
        active_30d: rows.filter((a) => a.last_activity_at && new Date(a.last_activity_at).getTime() >= since).length,
        points_outstanding: rows.reduce((s, a) => s + a.points, 0),
        earned_30d: txs.filter((t) => t.type === 'earn').reduce((s, t) => s + t.points, 0),
        redeemed_30d: -txs.filter((t) => t.type === 'redeem').reduce((s, t) => s + t.points, 0),
        codes_open: codes.filter((r) => r.status === 'issued').length,
        codes_used_30d: codes.filter((r) => r.status === 'used' && r.used_at && new Date(r.used_at).getTime() >= since).length,
        by_tier: byTier,
      }
    }
    const { data } = await api.get<ClubStats>(ENDPOINTS.LOYALTY.STATS(tenantId))
    return data
  },

  async rewards(tenantId: string): Promise<ClubReward[]> {
    if (USE_MOCK) {
      await delay()
      seedTenant(tenantId)
      return [...(store.rewards.get(tenantId) ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.points_cost - b.points_cost)
    }
    const { data } = await api.get<ClubReward[]>(ENDPOINTS.LOYALTY.REWARDS(tenantId))
    return data
  },

  async saveReward(tenantId: string, input: Partial<RewardInput>, id?: string): Promise<ClubReward> {
    if (USE_MOCK) {
      await delay()
      seedTenant(tenantId)
      const list = store.rewards.get(tenantId)!
      if (id) {
        const row = list.find((r) => r.id === id)
        if (!row) refuse('reward_not_found', 404)
        Object.assign(row, input)
        return { ...row }
      }
      const row: ClubReward = {
        id: nextId('rw'), name: '', description: '', points_cost: 1, minimum_tier: '', active: true, expires_at: null,
        sort_order: list.length, created_at: new Date().toISOString(), ...input,
      }
      list.push(row)
      return { ...row }
    }
    const { data } = id
      ? await api.patch<ClubReward>(ENDPOINTS.LOYALTY.REWARD(tenantId, id), input)
      : await api.post<ClubReward>(ENDPOINTS.LOYALTY.REWARDS(tenantId), input)
    return data
  },

  /** Rewards are switched off, never deleted: issued codes keep their name. */
  async disableReward(tenantId: string, id: string): Promise<ClubReward> {
    if (USE_MOCK) return this.saveReward(tenantId, { active: false }, id)
    const { data } = await api.delete<ClubReward>(ENDPOINTS.LOYALTY.REWARD(tenantId, id))
    return data
  },

  async lookupCode(tenantId: string, code: string): Promise<Redemption> {
    if (USE_MOCK) {
      await delay()
      const row = store.redemptions.find((r) => r.tenant_id === tenantId && r.code === code.trim().toUpperCase())
      if (!row) refuse('redemption_not_found', 404)
      return { ...row }
    }
    const { data } = await api.post<Redemption>(ENDPOINTS.LOYALTY.CODE_LOOKUP(tenantId), { code: code.trim() })
    return data
  },

  async useCode(tenantId: string, redemptionId: string, branchId?: string | null): Promise<Redemption> {
    if (USE_MOCK) {
      await delay()
      const row = store.redemptions.find((r) => r.tenant_id === tenantId && r.id === redemptionId)
      if (!row) refuse('redemption_not_found', 404)
      if (row.status !== 'issued') refuse('redemption_closed')
      Object.assign(row, { status: 'used', used_at: new Date().toISOString(), used_branch_name: branchId ? 'Main' : '' })
      return { ...row }
    }
    const { data } = await api.post<Redemption>(ENDPOINTS.LOYALTY.CODE_USE(tenantId, redemptionId), branchId ? { branch_id: branchId } : {})
    return data
  },

  async members(tenantId: string, params: { search?: string; page?: number; user?: string } = {}): Promise<Paged<ClubMember>> {
    if (USE_MOCK) {
      await delay()
      seedTenant(tenantId)
      const q = (params.search ?? '').trim().toLowerCase()
      const digits = (s: string) => s.replace(/\D/g, '')
      const rows = store.accounts
        .filter((a) => a.tenant_id === tenantId)
        .filter((a) => !params.user || a.user_id === params.user || (digits(a.user_id) !== '' && Number(digits(a.user_id)) === Number(params.user)))
        .filter((a) => !q || a.name.toLowerCase().includes(q) || a.phone.includes(q))
        .sort((a, b) => b.lifetime_points - a.lifetime_points)
        .map(mockMember)
      return page(rows, params.page ?? 1)
    }
    const { data } = await api.get<Paged<ClubMember>>(ENDPOINTS.LOYALTY.MEMBERS(tenantId), {
      params: { search: params.search || undefined, page: params.page, user: params.user || undefined },
    })
    return data
  },

  /** One customer's club account at this business, or null before their first points. */
  async member(tenantId: string, userId: string): Promise<ClubMember | null> {
    const res = await this.members(tenantId, { user: userId })
    return res.results[0] ?? null
  },

  /** A hand correction (counts toward the tier); never below zero. */
  async adjust(tenantId: string, accountId: string, points: number, reason: string): Promise<ClubMember> {
    if (USE_MOCK) {
      await delay()
      const a = store.accounts.find((x) => x.tenant_id === tenantId && x.id === accountId)
      if (!a) refuse('not_found', 404)
      if (a.points + points < 0) refuse('not_enough_points')
      mockPost(a, 'adjustment', points, reason, true)
      return mockMember(a)
    }
    const { data } = await api.post<ClubMember>(ENDPOINTS.LOYALTY.ADJUST(tenantId, accountId), { points, reason })
    return data
  },
}
