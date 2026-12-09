/**
 * Loyalty club (phase 3) — shapes of the /api/loyalty/ endpoints.
 *
 * Points are per business. They are earned on the server only (an order done,
 * an appointment completed) and taken back on a refund. A reward gives a short
 * code that staff mark used in the console and apply in person.
 */

export type LoyaltyTier = 'bronze' | 'silver' | 'gold' | 'platinum'

export const LOYALTY_TIERS: LoyaltyTier[] = ['bronze', 'silver', 'gold', 'platinum']

export type LoyaltyThresholds = Record<LoyaltyTier, number>

export interface TierProgress {
  tier: LoyaltyTier
  next_tier: LoyaltyTier | null
  points_to_next: number
  thresholds: LoyaltyThresholds
}

export interface ClubReward {
  id: string
  name: string
  description: string
  points_cost: number
  minimum_tier: LoyaltyTier | ''
  active: boolean
  expires_at: string | null
  sort_order: number
  created_at: string
}

export type RedemptionStatus = 'issued' | 'used' | 'returned'

export interface Redemption {
  id: string
  code: string
  reward_name: string
  points: number
  status: RedemptionStatus
  created_at: string
  used_at: string | null
  used_branch_name: string
  customer_name: string
  customer_phone: string
}

/** One business's club as the signed-in customer sees it. */
export interface ClubSummary extends TierProgress {
  tenant_id: string
  business_name: string
  enabled: boolean
  /** Spend per point, by currency code (decimal strings). */
  rates: Record<string, string>
  expiry_months: number
  points: number
  lifetime_points: number
  rewards: ClubReward[]
  /** My codes not used yet. */
  codes: Redemption[]
}

export interface MyClub extends TierProgress {
  tenant_id: string
  business_name: string
  tenant_slug: string
  points: number
  lifetime_points: number
  /** Asked with `since`: points earned from then on, less refunds. */
  earned_since?: number
}

export type ClubTransactionType = 'earn' | 'redeem' | 'return' | 'expire' | 'adjustment' | 'reversal'

export interface ClubTransaction {
  id: string
  type: ClubTransactionType
  points: number
  description: string
  order_number: string | null
  created_at: string
}

export interface Paged<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

// ── Console ──────────────────────────────────────────────────────────────────

export interface LoyaltyProgram {
  enabled: boolean
  spend_per_point: Record<string, string>
  /** Defaults merged with the business's own rates. */
  rates: Record<string, string>
  silver_at: number
  gold_at: number
  platinum_at: number
  expiry_months: number
}

export type LoyaltyProgramInput = Omit<LoyaltyProgram, 'rates'>

export interface RewardInput {
  name: string
  description: string
  points_cost: number
  minimum_tier: LoyaltyTier | ''
  active: boolean
  expires_at: string | null
  sort_order?: number
}

export interface ClubMember {
  id: string
  name: string
  phone: string
  points: number
  lifetime_points: number
  tier: LoyaltyTier
  last_activity_at: string | null
}

export interface ClubStats {
  members: number
  active_30d: number
  points_outstanding: number
  earned_30d: number
  redeemed_30d: number
  codes_open: number
  codes_used_30d: number
  by_tier: Record<LoyaltyTier, number>
}

/** The tier a lifetime total reaches under these thresholds. */
export function tierFor(lifetime: number, t: Pick<LoyaltyProgram, 'silver_at' | 'gold_at' | 'platinum_at'>): LoyaltyTier {
  if (lifetime >= t.platinum_at) return 'platinum'
  if (lifetime >= t.gold_at) return 'gold'
  if (lifetime >= t.silver_at) return 'silver'
  return 'bronze'
}

/** Whether a member of `tier` may take a reward that needs `minimum`. */
export function tierAllows(tier: LoyaltyTier, minimum: LoyaltyTier | ''): boolean {
  return !minimum || LOYALTY_TIERS.indexOf(tier) >= LOYALTY_TIERS.indexOf(minimum)
}
